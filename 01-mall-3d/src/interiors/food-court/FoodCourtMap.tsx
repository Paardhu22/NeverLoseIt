import {useEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Html, OrbitControls} from '@react-three/drei';
import {MathUtils, Vector3, type Group} from 'three';
import {WebGLErrorBoundary} from '../../FallbackFloorSvg';
import {computePolylineLength, samplePolyline} from '../../geometry';
import type {MallRoute, Point} from '@never-lose-it/recovery-logic';
import {DiningChairs, Furniture, PlantFallback, TableFallback} from './Furniture';
import {createFoodCourtLayout, foodCourtNavigation, getFoodCourtRoute, type FoodCourtLayout, type FoodCourtRestaurant, type FoodCourtSelection, type FoodCourtTable, type FoodCourtZone} from './layout';
import './food-court.css';

export type FoodCourtMapProps={
  layout?:FoodCourtLayout;height?:number|string;className?:string;
  onTableSelect?:(table:FoodCourtTable,zone:FoodCourtZone)=>void;
  onRestaurantSelect?:(restaurant:FoodCourtRestaurant,zone:FoodCourtZone)=>void;
  onZoneSelect?:(zone:FoodCourtZone)=>void;
  onExit?:()=>void;initialSelection?:FoodCourtSelection;
};
const shell:CSSProperties={position:'relative',height:'100%',width:'100%',background:'#000',overflow:'hidden',color:'#f2edf6'};
function canRender(){if(typeof document === 'undefined')return false;try{const canvas=document.createElement('canvas');return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));}catch{return false;}}

function Camera({layout,focus,top}:{layout:FoodCourtLayout;focus?:Point;top:boolean}) {
  const controls=useRef<any>(null);
  const interacting=useRef(false);
  const {camera,size}=useThree();
  const lastFocus=useRef('');
  const desired=useRef(new Vector3());
  useFrame((_,delta)=>{
    const key=`${focus?.x}:${focus?.z}:${top}:${size.width}:${size.height}`;
    if(lastFocus.current !== key){lastFocus.current=key;interacting.current=false;}
    if(!controls.current || interacting.current)return;
    const target=new Vector3((focus?.x ?? 0)*.72,0,(focus?.z ?? 0)*.72);
    desired.current.copy(target).add(top ? new Vector3(0,65,.01) : new Vector3(7,51,34));
    const speed=1-Math.exp(-4*Math.min(delta,.05));
    camera.position.lerp(desired.current,speed);controls.current.target.lerp(target,speed);
    const fit=Math.min(size.width/(layout.width+7),size.height/(layout.depth+14));
    if('zoom' in camera){camera.zoom=MathUtils.lerp(camera.zoom,Math.max(3,fit*(focus ? 1.55 : 1)),speed);camera.updateProjectionMatrix();}
    controls.current.update();
  });
  return <OrbitControls ref={controls} makeDefault enableDamping minPolarAngle={.01} maxPolarAngle={Math.PI/2.3} minZoom={2} maxZoom={34} onStart={()=>{interacting.current=true;}}/>;
}
function RouteRibbon({route,playing,onComplete}:{route:MallRoute;playing:boolean;onComplete:()=>void}) {
  const marker=useRef<Group>(null),progress=useRef(0);
  const points=route.segments[0]?.points ?? [];
  const length=useMemo(()=>computePolylineLength(points),[points]);
  useEffect(()=>{progress.current=0;},[route]);
  useEffect(()=>{if(playing && progress.current>=1)progress.current=0;},[playing]);
  useFrame((_,delta)=>{if(!marker.current || length<.01)return;if(playing && progress.current<1) {progress.current=Math.min(1,progress.current+Math.min(delta,.05)/Math.max(length/7,3));if(progress.current===1)onComplete();}const sample=samplePolyline(points,progress.current);marker.current.position.set(sample.point.x,.42,sample.point.z);});
  return <group>{points.slice(1).map((point,index)=>{const from=points[index],dx=point.x-from.x,dz=point.z-from.z;return <mesh key={index} position={[(from.x+point.x)/2,.18,(from.z+point.z)/2]} rotation={[0,-Math.atan2(dz,dx),0]}><boxGeometry args={[Math.hypot(dx,dz),.06,.18]}/><meshBasicMaterial color="#9476b3"/></mesh>;})}<group ref={marker}><mesh><cylinderGeometry args={[.3,.3,.12,16]}/><meshBasicMaterial color="#eee2ff"/></mesh></group></group>;
}
function CounterDetails({counter,layout}:{counter:FoodCourtRestaurant;layout:FoodCourtLayout}) {
  return <group>
    <group position={[2.5,1.44,.35]}><Furniture asset={layout.assets.register} size={[.72,.62,.65]} fallback={<mesh position={[0,.22,0]}><boxGeometry args={[.55,.44,.5]}/><meshStandardMaterial color="#686171"/></mesh>}/></group>
    <mesh position={[-1.1,1.47,.1]}><boxGeometry args={[3.8,.08,1.3]}/><meshStandardMaterial color="#d4c2a6" roughness={.6}/></mesh>
    {counter.style === 'oven' ? <group position={[-.8,1.48,-.35]}><mesh position={[0,.5,0]}><boxGeometry args={[1.8,1,.85]}/><meshStandardMaterial color="#ac8876"/></mesh><mesh position={[0,.42,.44]}><boxGeometry args={[1.35,.55,.03]}/><meshStandardMaterial color="#403337"/></mesh><mesh position={[0,.15,.47]}><boxGeometry args={[1.35,.05,.05]}/><meshStandardMaterial color="#d8b08e"/></mesh></group> : counter.style === 'cafe' ? <group position={[-.9,1.48,-.2]}><Furniture asset={layout.assets.bread} size={[2.2,.95,1]} fallback={<mesh position={[0,.3,0]}><boxGeometry args={[2,.6,.9]}/><meshStandardMaterial color="#b8997a"/></mesh>}/></group> : [-2.3,-1.1,.1].map((x,index)=><group key={x} position={[x,1.53,.05]}><mesh><cylinderGeometry args={[.35,.3,.18,16]}/><meshStandardMaterial color="#f6eddf"/></mesh><mesh position={[0,.12,0]}><cylinderGeometry args={[.29,.29,.08,12]}/><meshStandardMaterial color={counter.style === 'garden' ? ['#8fa779','#cfb995','#9baf82'][index] : counter.style === 'sushi' ? ['#d8b9a3','#acbf9e','#e3ceaf'][index] : '#d8ba89'}/></mesh></group>)}
    {[-2.4,0,2.4].map(x=><mesh key={x} position={[x,3.35,-.2]}><cylinderGeometry args={[.24,.35,.28,14]}/><meshStandardMaterial color="#e8dcc5" roughness={.7}/></mesh>)}
    <mesh position={[0,3.68,.8]}><boxGeometry args={[6.8,.04,.06]}/><meshStandardMaterial color="#f0dcc0" emissive="#f0dcc0" emissiveIntensity={.35}/></mesh>
  </group>;
}
function ZoneMarker({zone,active,onSelect}:{zone:FoodCourtZone;active:boolean;onSelect:()=>void}) {
  const halo=useRef<import('three').Mesh>(null);
  const reduced=useRef(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useFrame(state=>{if(halo.current && active && !reduced.current) {const scale=1+Math.sin(state.clock.elapsedTime*2.5)*.08;halo.current.scale.set(scale,scale,1);}});
  return <group position={[zone.marker.x,0,zone.marker.z]} onClick={event=>{event.stopPropagation();onSelect();}}>
    <mesh ref={halo} position={[0,.1,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[active ? .8 : .7,active ? 1.2 : 1,36]}/><meshBasicMaterial color={zone.color} transparent opacity={active ? .95 : .6}/></mesh>
    <mesh position={[0,1,0]}><boxGeometry args={[.1,1.8,.1]}/><meshStandardMaterial color="#7f7489"/></mesh><mesh position={[0,1.95,0]}><boxGeometry args={[1.15,.65,.12]}/><meshStandardMaterial color={zone.color} emissive={zone.color} emissiveIntensity={active ? .25 : 0}/></mesh>
    <Html position={[0,2.8,0]} center style={{pointerEvents:'none'}}><span className={`court-zone-label ${active ? 'is-active' : ''}`}>{zone.name}<small>Interior search zone</small></span></Html>
  </group>;
}
function CourtScene({layout,selected,hovered,top,onSelect,onHover,route,routePlaying,onRouteEnd}:{layout:FoodCourtLayout;selected?:FoodCourtSelection;hovered?:string;top:boolean;onSelect:(selection:FoodCourtSelection)=>void;onHover:(id?:string)=>void;route?:MallRoute;routePlaying:boolean;onRouteEnd:()=>void}) {
  const activeZone=layout.zones.find(zone=>zone.id === selected?.zoneId);
  const focus=selected?.kind === 'table' ? layout.tables.find(table=>table.id === selected.id)?.position : selected?.kind === 'restaurant' ? layout.restaurants.find(counter=>counter.id === selected.id)?.position : undefined;
  return <>
    <color attach="background" args={['#000']}/><ambientLight intensity={1.1}/><hemisphereLight args={['#fff7ed','#9a8b9c',1.2]}/><directionalLight position={[12,30,18]} intensity={2} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-34} shadow-camera-right={34} shadow-camera-top={28} shadow-camera-bottom={-28} shadow-normalBias={.03}/>
    <Camera layout={layout} focus={focus} top={top}/>
    <mesh position={[0,-.18,0]} receiveShadow><boxGeometry args={[layout.width,.35,layout.depth]}/><meshStandardMaterial color="#e3dcd0" roughness={.9}/></mesh>
    <mesh position={[0,-.38,0]}><boxGeometry args={[layout.width+.2,.12,layout.depth+.2]}/><meshStandardMaterial color="#858085" roughness={.7}/></mesh>
    {layout.zones.map(zone=><mesh key={zone.id} position={[zone.bounds.x,.012,zone.bounds.z]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[zone.bounds.width,zone.bounds.depth]}/><meshStandardMaterial color={zone.color} transparent opacity={activeZone?.id === zone.id ? .5 : .22} depthWrite={false}/></mesh>)}
    <mesh position={[0,.017,1]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[7.2,layout.depth-2]}/><meshStandardMaterial color="#f7f2e7" roughness={.9}/></mesh>
    <mesh position={[0,.019,2.5]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[layout.width-3,2.2]}/><meshStandardMaterial color="#f7f2e7" roughness={.9}/></mesh>
    <mesh position={[0,1.4,-layout.depth/2]}><boxGeometry args={[layout.width,.1, .15]}/><meshStandardMaterial color="#7f777b"/></mesh>
    {layout.restaurants.map(counter=><group key={counter.id} position={[counter.position.x,0,counter.position.z]} onClick={event=>{event.stopPropagation();onSelect({kind:'restaurant',id:counter.id,label:counter.name,zoneId:counter.zoneId});}} onPointerOver={event=>{event.stopPropagation();onHover(counter.id);}} onPointerOut={()=>onHover(undefined)}>
      <Furniture asset={layout.assets.counter} size={[2.2,1.35,2.8]} fallback={<group><mesh position={[0,.62,0]} castShadow receiveShadow><boxGeometry args={[7,1.24,2.6]}/><meshStandardMaterial color={counter.color} roughness={.7}/></mesh><mesh position={[0,1.3,0]} castShadow><boxGeometry args={[7.2,.12,2.8]}/><meshStandardMaterial color="#f3e8d5" roughness={.5}/></mesh></group>}/>
      {layout.assets.counter?.catalogId && [-2.8,-1.4,1.4,2.8].map(x=><group key={x} position={[x,0,0]}><Furniture asset={layout.assets.counter} size={[2.2,1.35,2.8]} fallback={null}/></group>)}
      <mesh position={[0,1.38,0]} receiveShadow><boxGeometry args={[7.2,.12,2.8]}/><meshStandardMaterial color="#f3e8d5" roughness={.5}/></mesh>
      <mesh position={[0,2.05,-1.35]} castShadow><boxGeometry args={[7.4,3.5,.3]}/><meshStandardMaterial color={counter.color} roughness={.8}/></mesh>
      <mesh position={[0,3.9,-.5]} castShadow><boxGeometry args={[7.6,.2,3]}/><meshStandardMaterial color={counter.color}/></mesh>
      <CounterDetails counter={counter} layout={layout}/>
      <Html position={[0,4.65,-.6]} center style={{pointerEvents:'none'}}><span className={`court-counter-label ${hovered === counter.id || selected?.id === counter.id ? 'is-active' : ''}`} style={{borderColor:counter.color}}>{counter.name}<small>{selected?.id === counter.id ? counter.menu?.join(' · ') ?? counter.subtitle : counter.subtitle}</small></span></Html>
      {(selected?.id === counter.id || hovered === counter.id) && <mesh position={[0,.06,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[3.8,3.95,4]}/><meshBasicMaterial color="#bfa7d9"/></mesh>}
    </group>)}
    {layout.tables.map(table=>{
      const zone=layout.zones.find(value=>value.id === table.zoneId)!;const active=selected?.id === table.id || hovered === table.id;
      return <group key={table.id} position={[table.position.x,0,table.position.z]} onClick={event=>{event.stopPropagation();onSelect({kind:'table',id:table.id,label:table.label,zoneId:table.zoneId});}} onPointerOver={event=>{event.stopPropagation();onHover(table.id);}} onPointerOut={()=>onHover(undefined)}>
        <Furniture asset={layout.assets.table} size={[2.4,1.2,2.4]} fallback={<TableFallback color={zone.color}/>}/>
        <mesh position={[0,1.18,0]}><cylinderGeometry args={[.13,.11,.2,8]}/><meshStandardMaterial color="#eee5d4"/></mesh><mesh position={[0,1.4,0]}><coneGeometry args={[.18,.35,5]}/><meshStandardMaterial color="#8daa87"/></mesh>
        {active && <mesh position={[0,.08,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[1.35,1.5,40]}/><meshBasicMaterial color="#9675b4"/></mesh>}
        <Html position={[0,1.75,0]} center style={{pointerEvents:'none'}}><span className={`court-table-label ${active ? 'is-active' : ''}`}>{table.label}</span></Html>
      </group>;
    })}
    <DiningChairs layout={layout} onSelect={id=>{const table=layout.tables.find(value=>value.id === id);if(table)onSelect({kind:'table',id,label:table.label,zoneId:table.zoneId});}}/>
    {layout.plants.map((plant,index)=><group key={index} position={[plant.x,0,plant.z]}><Furniture asset={layout.assets.plant} size={[1.45,2.7,1.45]} fallback={<PlantFallback/>}/></group>)}
    {layout.waitingBenches.map((bench,index)=><group key={index} position={[bench.x,0,bench.z]}><Furniture asset={layout.assets.bench} size={[3.8,1.5,1.2]} fallback={<group><mesh position={[0,.52,0]} castShadow><boxGeometry args={[3.7,.22,1]}/><meshStandardMaterial color="#bba68f" roughness={.8}/></mesh><mesh position={[0,.92,-.45]} castShadow><boxGeometry args={[3.7,.8,.12]}/><meshStandardMaterial color="#c3b09c"/></mesh></group>}/></group>)}
    {layout.zones.map(zone=><ZoneMarker key={zone.id} zone={zone} active={activeZone?.id === zone.id} onSelect={()=>onSelect({kind:'zone',id:zone.id,label:zone.name,zoneId:zone.id})}/>)}
    {route && <RouteRibbon route={route} playing={routePlaying} onComplete={onRouteEnd}/>}
  </>;
}
function Plan({layout,selected,onSelect,route}:{layout:FoodCourtLayout;selected?:FoodCourtSelection;onSelect:(selection:FoodCourtSelection)=>void;route?:MallRoute}) {
  return <svg className="food-court-plan" viewBox={`${-layout.width/2-2} ${-layout.depth/2-2} ${layout.width+4} ${layout.depth+4}`} role="group" aria-label={`${layout.name} interactive floor plan`}>
    <rect x={-layout.width/2} y={-layout.depth/2} width={layout.width} height={layout.depth} rx=".8" fill="#dcd6cb"/>
    {layout.zones.map(zone=><rect key={zone.id} x={zone.bounds.x-zone.bounds.width/2} y={zone.bounds.z-zone.bounds.depth/2} width={zone.bounds.width} height={zone.bounds.depth} fill={zone.color} opacity=".32"/>)}
    <rect x="-3.6" y={-layout.depth/2} width="7.2" height={layout.depth} fill="#f4eee3"/>
    {layout.restaurants.map(counter=><g key={counter.id} aria-pressed={selected?.id === counter.id} role="button" tabIndex={0} aria-label={`Restaurant ${counter.name}`} onClick={()=>onSelect({kind:'restaurant',id:counter.id,label:counter.name,zoneId:counter.zoneId})} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect({kind:'restaurant',id:counter.id,label:counter.name,zoneId:counter.zoneId});}}}><rect x={counter.position.x-3.7} y={counter.position.z-1.7} width="7.4" height="3.4" rx=".4" fill={counter.color} stroke={selected?.id === counter.id ? '#655078' : 'none'} strokeWidth=".3"/><text x={counter.position.x} y={counter.position.z+.2} textAnchor="middle" fontSize=".8" fill="#433b49">{counter.name}</text></g>)}
    {route && <polyline points={route.segments[0].points.map(point=>`${point.x},${point.z}`).join(' ')} fill="none" stroke="#8a63a7" strokeWidth=".24" strokeDasharray=".4 .25"/>}
    {layout.tables.map(table=><g key={table.id} aria-pressed={selected?.id === table.id} role="button" tabIndex={0} aria-label={`Table ${table.label}`} onClick={()=>onSelect({kind:'table',id:table.id,label:table.label,zoneId:table.zoneId})} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect({kind:'table',id:table.id,label:table.label,zoneId:table.zoneId});}}}><circle cx={table.position.x} cy={table.position.z} r="1.3" fill={layout.zones.find(zone=>zone.id === table.zoneId)?.color} stroke={selected?.id === table.id ? '#655078' : '#a39b99'} strokeWidth={selected?.id === table.id ? .28 : .08}/><text x={table.position.x} y={table.position.z+.25} textAnchor="middle" fill="#44394d" fontSize=".9">{table.label}</text></g>)}
    {layout.zones.map(zone=><g key={zone.id} aria-pressed={selected?.id === zone.id} role="button" tabIndex={0} aria-label={`Virtual recovery zone ${zone.name}`} onClick={()=>onSelect({kind:'zone',id:zone.id,label:zone.name,zoneId:zone.id})} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect({kind:'zone',id:zone.id,label:zone.name,zoneId:zone.id});}}}><circle cx={zone.marker.x} cy={zone.marker.z} r=".95" fill={zone.color} stroke="#756281" strokeWidth=".2"/></g>)}
  </svg>;
}

export function FoodCourtMap({layout:provided,height='100%',className='',onTableSelect,onRestaurantSelect,onZoneSelect,onExit,initialSelection}:FoodCourtMapProps) {
  const layout=useMemo(()=>provided ?? createFoodCourtLayout(),[provided]);
  const graph=useMemo(()=>foodCourtNavigation(layout),[layout]);
  const [selected,setSelected]=useState<FoodCourtSelection|undefined>(initialSelection);
  const [routePlaying,setRoutePlaying]=useState(()=>typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [routeComplete,setRouteComplete]=useState(false);
  const directoryToggle=useRef<HTMLButtonElement>(null);
  const [hovered,setHovered]=useState<string>();
  const [top,setTop]=useState(false);
  const [directory,setDirectory]=useState(false);
  const [directoryTab,setDirectoryTab]=useState<'tables'|'restaurants'|'zones'>('tables');
  const [webgl,setWebgl]=useState(canRender);
  const result=useMemo(()=>selected ? getFoodCourtRoute(graph,selected) : undefined,[graph,selected]);
  const route=result?.ok ? result.value : undefined;
  const zone=layout.zones.find(value=>value.id === selected?.zoneId);
  function select(value:FoodCourtSelection) {
    if(directory) {setDirectory(false);directoryToggle.current?.focus();}setSelected(value);setRouteComplete(false);const target=layout.zones.find(zone=>zone.id === value.zoneId)!;
    if(value.kind === 'table') onTableSelect?.(layout.tables.find(table=>table.id === value.id)!,target);
    else if(value.kind === 'restaurant') onRestaurantSelect?.(layout.restaurants.find(counter=>counter.id === value.id)!,target);
    else onZoneSelect?.(target);
  }
  const fallback=<Plan layout={layout} selected={selected} onSelect={select} route={route}/>;
  return <section className={`food-court-map ${className}`} aria-label={`${layout.name} interactive interior`} style={{...shell,height,cursor:hovered ? 'pointer' : 'grab'}}>
    {webgl ? <WebGLErrorBoundary fallback={fallback}><Canvas orthographic camera={{position:[7,51,34],zoom:9,near:.1,far:300}} shadows dpr={[1,1.5]} gl={{antialias:true,powerPreference:'high-performance'}} onCreated={({gl})=>{gl.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();setWebgl(false);},{once:true});}}><CourtScene layout={layout} selected={selected} hovered={hovered} top={top} onSelect={select} onHover={setHovered} route={route} routePlaying={routePlaying} onRouteEnd={()=>{setRouteComplete(true);setRoutePlaying(false);}}/></Canvas></WebGLErrorBoundary> : fallback}
    <div className="court-controls" role="toolbar" aria-label="Food court controls"><button aria-pressed={top} onClick={()=>setTop(value=>!value)}>{top ? '3D view' : 'Overhead'}</button><button ref={directoryToggle} aria-expanded={directory} onClick={()=>setDirectory(value=>!value)}>Tables & restaurants</button>{route && selected?.kind !== 'zone' && <button aria-pressed={routePlaying} onClick={()=>{setRouteComplete(false);setRoutePlaying(value=>!value);}}>{routePlaying ? 'Pause route' : routeComplete ? 'Replay route' : 'Play route'}</button>}{onExit && <button className="court-standalone-exit" onClick={onExit}>Back to mall</button>}</div>
    {directory && <div className="court-directory" role="region" aria-label="Food court accessible directory"><div className="court-directory-header"><span>Find your place</span><button className="court-directory-close" onClick={()=>setDirectory(false)}>Close</button></div><nav className="court-directory-tabs" aria-label="Food court directory categories">{(['tables','restaurants','zones'] as const).map(tab=><button key={tab} aria-pressed={directoryTab === tab} onClick={()=>setDirectoryTab(tab)}>{tab === 'zones' ? 'Search zones' : tab[0].toUpperCase()+tab.slice(1)}</button>)}</nav>{directoryTab === 'tables' ? <div className="court-table-grid">{layout.tables.map(table=><button key={table.id} aria-label={`Table ${table.label}`} aria-pressed={selected?.id === table.id} onClick={()=>select({kind:'table',id:table.id,label:table.label,zoneId:table.zoneId})}>{table.label}</button>)}</div> : directoryTab === 'restaurants' ? layout.restaurants.map(counter=><button className="court-directory-place" key={counter.id} aria-pressed={selected?.id === counter.id} onClick={()=>select({kind:'restaurant',id:counter.id,label:counter.name,zoneId:counter.zoneId})}>{counter.name}<small>{counter.subtitle}</small></button>) : layout.zones.map(zone=><button className="court-directory-place" key={zone.id} aria-pressed={selected?.id === zone.id} onClick={()=>select({kind:'zone',id:zone.id,label:zone.name,zoneId:zone.id})}>{zone.name}</button>)}</div>}

    {selected && <div className="court-selection" role="status"><strong>{selected.kind === 'table' ? `Table ${selected.label}` : selected.label}</strong><span>{zone?.name} · Interior search zone, not a staffed pickup point</span>{route && selected.kind !== 'zone' && <small>{routeComplete ? 'Search zone reached' : 'Follow the highlighted aisles'} · {Math.round(computePolylineLength(route.segments[0].points))} m</small>}{result && !result.ok && <small>{result.error.message}</small>}</div>}
  </section>;
}
