import {useCallback, useEffect, useRef, useState} from 'react';
import type {AgentEvent, CoordinatorResult, FoundItem, Mall} from '@never-lose-it/recovery-logic';
import {ApiError, api, checkpointInventory, mergeEvents, submitWithEvents, type Health} from './api';

export function useRecoveryBackend(mall:Mall) {
  const [health,setHealth]=useState<Health>();
  const [state,setState]=useState<'connecting'|'connected'|'offline'>('connecting');
  const [items,setItems]=useState<FoundItem[]>([]);
  const [events,setEvents]=useState<AgentEvent[]>([]);
  const [history,setHistory]=useState<CoordinatorResult[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const submitting=useRef(false);
  const ready=useRef(false);
  const generation=useRef(0);
  const loadInventory=useCallback(async(signal?:AbortSignal) => {
    const pages=await Promise.all(mall.floors.flatMap(floor => floor.checkpoints).map(point => checkpointInventory(point.id,signal)));
    if (!signal?.aborted) setItems([...new Map(pages.flat().map(item => [item.id,item])).values()]);
  },[mall]);
  useEffect(() => {
    const controller=new AbortController();
    generation.current+=1; ready.current=false; setState('connecting'); setError(''); setItems([]);
    (async() => {
      try {
        const status=await api<Health>('/health',{signal:controller.signal});
        await api('/mall',{method:'PUT',body:JSON.stringify(mall),signal:controller.signal});
        await loadInventory(controller.signal);
        if (!controller.signal.aborted) {setHealth(status);setState('connected');ready.current=true;}
      } catch(error) {if (!controller.signal.aborted) {setHealth(undefined);setState('offline');setError((error as Error).message);}}
    })();
    return () => {controller.abort();ready.current=false;};
  },[mall,loadInventory,revision]);
  const refresh=useCallback(async() => {
    try {await loadInventory();} catch(error) {setError((error as Error).message);if(error instanceof ApiError && error.code === 'connection-failed') {ready.current=false;setState('offline');}}
  },[loadInventory]);
  const submit=async(kind:'lost'|'found',form:FormData) => {
    if (!ready.current) throw new Error('Wait for the backend connection and layout sync before submitting.');
    if (submitting.current) throw new Error('A report is already processing.');
    submitting.current=true;setBusy(true);setEvents([]);setError('');
    const layoutGeneration=generation.current;
    try {
      const result=await submitWithEvents(kind,form,incoming => setEvents(previous => mergeEvents(previous,incoming)));
      setHistory(previous => [result,...previous]);
      if (generation.current === layoutGeneration) await refresh();
      return result;
    } catch(error) {setError((error as Error).message);if(error instanceof ApiError && error.code === 'connection-failed') {ready.current=false;setState('offline');}throw error;}
    finally {submitting.current=false;setBusy(false);}
  };
  return {health,state,items,events,history,busy,error,submit,refresh,reconnect:() => setRevision(value=>value+1)};
}
export function visitorReference():string {
  if (typeof sessionStorage === 'undefined') return 'visitor-server-render';
  try {
    let id=sessionStorage.getItem('nli-visitor');
    if (!id) {id=`visitor-${crypto.randomUUID()}`;sessionStorage.setItem('nli-visitor',id);}
    return id;
  } catch {return `visitor-${crypto.randomUUID()}`;}
}
