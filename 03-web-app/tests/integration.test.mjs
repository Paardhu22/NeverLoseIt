import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = await mkdtemp(resolve(workspace, 'tests/.test-build-'));
after(() => rm(temporary, {recursive:true,force:true}));
const bundle = await build({absWorkingDir:workspace,metafile:true,entryPoints:{...Object.fromEntries(['App','workflows','integration','demo-inventory','api','LiveRecovery','StaffDesk'].map(file => [file,resolve(workspace,`src/${file}.${['integration','demo-inventory','api'].includes(file) ? 'ts' : 'tsx'}`)])),foodCourt:resolve(workspace,'../01-mall-3d/src/interiors/food-court/layout.ts'),recovery:'@never-lose-it/recovery-logic'},outdir:temporary,outExtension:{'.js':'.mjs'},bundle:true,loader:{'.css':'empty'},plugins:[{name:'local-model-urls',setup(build){build.onLoad({filter:/\.glb(?:\?url)?$/},args=>({contents:`export default ${JSON.stringify(args.path)}`,loader:'js'}));}}],platform:'node',format:'esm',jsx:'automatic',external:['react','react-dom','react-dom/*','@react-three/*','three','three/*'],logLevel:'silent'});
const {syntheticInventory} = await import(pathToFileURL(resolve(temporary,'demo-inventory.mjs')));
const {mall} = await import(pathToFileURL(resolve(temporary,'integration.mjs')));
const recovery = await import(pathToFileURL(resolve(temporary,'recovery.mjs')));
const client = await import(pathToFileURL(resolve(temporary,'api.mjs')));
const live = await import(pathToFileURL(resolve(temporary,'LiveRecovery.mjs')));
const {StaffDesk} = await import(pathToFileURL(resolve(temporary,'StaffDesk.mjs')));
const {App} = await import(pathToFileURL(resolve(temporary,'App.mjs')));
const {ReportForm, RecoveryFlow} = await import(pathToFileURL(resolve(temporary,'workflows.mjs')));

test('production requests and stream tickets use the configured HTTPS API origin', async () => {
  const origin='https://recovery-test.ngrok-free.dev';
  const output=resolve(temporary,'production-api.mjs');
  await build({entryPoints:[resolve(workspace,'src/api.ts')],outfile:output,bundle:true,platform:'node',format:'esm',
    define:{'import.meta.env':JSON.stringify({VITE_API_BASE_URL:origin+'/api/',DEV:false})}});
  const production=await import(pathToFileURL(output));
  const oldFetch=globalThis.fetch;
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,origin+'/api/staff/images/item-1');
      assert.equal(options.redirect,'error');
      assert.equal(options.headers.get('ngrok-skip-browser-warning'),'1');
      assert.equal(options.headers.get('authorization'),'Bearer synthetic-test-token');
      return new Response('synthetic image');
    };
    assert.equal(await (await production.apiFetch('/staff/images/item-1',{
      headers:{Authorization:'Bearer synthetic-test-token'}
    })).text(),'synthetic image');
    assert.equal(production.apiUrl('/runs/run-1/events?ticket='+encodeURIComponent('token/+')),origin+'/api/runs/run-1/events?ticket=token%2F%2B');
    assert.equal(client.apiUrl('/health'),'/api/health');
    const event={runId:'run-test',seq:1,agent:'visual',type:'completed',source:'mock'};
    const received=[];
    const seen=[];
    let streamFinished;
    const streamed=new Promise(resolve=>{streamFinished=resolve;});
    globalThis.fetch=async(url,options)=>{
      seen.push(new URL(url).pathname);
      if(url.endsWith('/api/runs'))return Response.json({ok:true,value:{ticket:'token/+'}});
      if(url.includes('/events?')){
        assert.equal(new URL(url).searchParams.get('ticket'),'token/+');
        assert.equal(new Headers(options.headers).get('ngrok-skip-browser-warning'),'1');
        assert.equal(new Headers(options.headers).get('authorization'),null);
        return new Response(`event: agent\ndata: ${JSON.stringify(event)}\n\nevent: end\ndata: {}\n\n`,{headers:{'content-type':'text/event-stream'}});
      }
      assert.ok(options.body instanceof FormData);
      await streamed;
      return Response.json({ok:true,value:{events:[event]}});
    };
    await production.submitWithEvents('lost',new FormData(),events=>{received.push(...events);streamFinished();});
    assert.deepEqual(seen.map(path=>path.replace(/runs\/[^/]+\/events/,'runs/:id/events')),['/api/runs','/api/runs/:id/events','/api/lost-reports']);
    assert.deepEqual(production.mergeEvents([],received),[event]);
  } finally {globalThis.fetch=oldFetch;}
});

test('canonical mall preserves store counts and valid inventory checkpoint IDs', () => {
  assert.deepEqual(mall.floors.map(f => f.stores.length),[15,15,15,3]);
  assert.deepEqual(mall.floors.map(f => f.checkpoints.length),[3,3,3,2]);
  const ids = mall.floors.flatMap(f => [...f.stores,...f.checkpoints,...f.connectors]).map(entity => entity.id);
  assert.equal(ids.length,new Set(ids).size);
  const checkpointIds = new Set(mall.floors.flatMap(f => f.checkpoints.map(c => c.id)));
  assert.ok(recovery.demoItems.every(item => checkpointIds.has(item.checkpointId)));
});

test('Rare Rabbit demonstration dynamically reaches the real f2-cp1 coordinate', () => {
  const result = recovery.findRoute(recovery.buildNavGraph(mall),{storeId:'rare-rabbit'},'f2-cp1');
  assert.ok(result.ok);
  assert.equal(result.value.segments[0].floorId,'f3');
  assert.equal(result.value.segments.at(-1).floorId,'f2');
  const target = mall.floors[1].checkpoints.find(c => c.id === 'f2-cp1');
  assert.deepEqual(result.value.segments.at(-1).points.at(-1),target.position);
  assert.ok(result.value.segments.some(segment => segment.transition));
});

test('immersive map starts without contextual clutter and preserves floating navigation', () => {
  const html = renderToString(createElement(App));
  assert.match(html,/aria-label="Mall navigation"/);
  assert.match(html,/class="map-space"/);
  assert.doesNotMatch(html,/class="context-panel"/);
  assert.match(html,/data-context="false"/);
  assert.match(html,/class="bottom-dock"/);
  assert.doesNotMatch(html,/A little lost|page-intro|map-legend/);
  assert.match(html,/Lexus Mall/);
  assert.match(html,/aria-label="Choose a floor"/);
  assert.match(html,/aria-label="Floor 3" aria-pressed="true"/);
  assert.equal((html.match(/class="checkpoint-card"/g) ?? []).length,0);
  assert.match(html,/Connecting/);
  assert.match(html,/Studio/);
});

test('report form uses the selected origin and keeps the mock submission explicit', () => {
  const html = renderToString(createElement(ReportForm,{mall,initialFloorId:'f3',initialStoreId:'rare-rabbit',onSubmit:()=>{}}));
  assert.match(html,/<option value="f3" selected="">Floor 3<\/option>/);
  assert.match(html,/<option value="rare-rabbit" selected="">Rare Rabbit<\/option>/);
  assert.match(html,/Save demo report/);
  assert.match(html,/does not contact mall staff/);
  assert.match(html,/minLength="8"/);
  assert.doesNotMatch(html,/type="password"/);
});

test('recovery starts as an explicit simulation with no private evidence input', () => {
  const html = renderToString(createElement(RecoveryFlow,{item:{id:'demo-01',title:'Black smartphone',checkpointId:'f2-cp1',category:'phones',status:'available',foundAt:'2026-12-08T10:00:00+05:30'},checkpoint:mall.floors[1].checkpoints[0],floorLabel:'Floor 2'}));
  assert.match(html,/Simulation only/);
  assert.match(html,/Try verification demo/);
  assert.doesNotMatch(html,/<input|<textarea/);
});


test('client bundle excludes private verification and server implementations', () => {
  const files = Object.keys(bundle.metafile.inputs);
  assert.ok(!files.some(file => /recovery-logic\/(?:src|server)\/(verification|server|fixtures|service|demo-private|gemini|agents|http|coordinator)\.ts$/.test(file)),files.join('\n'));
});

test('shared router connects the supplied mall without entering store interiors', () => {
  const graph = recovery.buildNavGraph(mall);
  for (const floor of mall.floors) for (const checkpoint of floor.checkpoints) {
    const result = recovery.findRoute(graph,{storeId:'rare-rabbit'},checkpoint.id);
    assert.ok(result.ok,`${checkpoint.id}: ${JSON.stringify(result)}`);
    assert.equal(result.value.checkpointId,checkpoint.id);
    assert.equal(result.value.segments.at(-1).floorId,floor.id);
    for (const segment of result.value.segments) {
      const current = mall.floors.find(f => f.id === segment.floorId);
      for (let index = 1; index < segment.points.length; index++) {
        const a=segment.points[index-1], b=segment.points[index];
        assert.ok(!current.stores.some(store => recovery.segmentCrossesPolygon(a,b,recovery.storePolygon(store))),`Route crosses a store on ${current.id}`);
      }
    }
  }
  assert.equal(recovery.findRoute(graph,{storeId:'missing'},'f2-cp1').ok,false);
});

test('shared report validation and matching work with the common data', () => {
  const input={description:'Brown shoulder bag with a long strap',category:'bags',lastSeenFloorId:'f3',lastSeenStoreId:'rare-rabbit'};
  const ctx={mall,now:'2026-12-08T12:00:00+05:30'};
  const report=recovery.createLostReport(input,ctx);
  assert.ok(report.ok);
  const matches=recovery.rankMatches(report.value,recovery.demoItems,{mall});
  assert.ok(matches.some(match => match.itemId==='demo-02'));
  assert.ok(matches.every(match => !match.isProofOfOwnership && match.requiresHumanReview));
  assert.equal(recovery.createLostReport({...input,lastSeenFloorId:'f1'},ctx).ok,false);
  assert.equal(recovery.createLostReport({...input,lastSeenAt:'2027-01-01T00:00:00Z'},ctx).ok,false);
  const another=recovery.createLostReport(input,{...ctx,existingIds:[report.value.id]});
  assert.ok(another.ok); assert.notEqual(another.value.id,report.value.id);
});


test('synthetic inventory covers every checkpoint, all categories and realistic public item types', () => {
  const ids = new Set();
  for (const item of syntheticInventory) {
    assert.ok(!ids.has(item.id)); ids.add(item.id);
    assert.ok(mall.floors.some(floor => floor.checkpoints.some(checkpoint => checkpoint.id === item.checkpointId)));
    assert.equal(item.status,'available');
    assert.ok(Number.isFinite(new Date(item.foundAt).getTime()));
    assert.ok(item.art);
  }
  for (const floor of mall.floors) for (const checkpoint of floor.checkpoints) assert.ok(syntheticInventory.filter(item => item.checkpointId === checkpoint.id).length >= 4);
  assert.equal(new Set(syntheticInventory.map(item => item.category)).size,5);
  for (const word of ['wallet','earbuds','bag','smartphone','watch']) assert.ok(syntheticInventory.some(item => item.title.toLowerCase().includes(word)));
});


test('AI badges use completed run attribution and distinguish live, mixed, mock and configured', () => {
  for (const [mode,label] of [['live','Live Gemini'],['mixed','Mixed AI'],['mock','Demo AI (mock)'],['none','Rules only']]) {
    const html=renderToString(createElement(live.AiBadge,{connected:true,mode})); assert.ok(html.includes(label),html);
  }
  assert.match(renderToString(createElement(live.AiBadge,{connected:true,health:{ai:{mode:'live'}}})),/Gemini configured/);
  assert.doesNotMatch(renderToString(createElement(live.AiBadge,{connected:true,health:{ai:{mode:'live'}}})),/Live Gemini/);
  assert.match(renderToString(createElement(live.AiBadge,{connected:false,mode:'live'})),/Offline demo/);
  const events=[{runId:'r',seq:1,type:'started',source:'gemini'}];
  assert.equal(client.eventAiMode(events),'none');
  assert.equal(client.eventAiMode([...events,{runId:'r',seq:2,type:'completed',source:'gemini'},{runId:'r',seq:3,type:'fallback',source:'mock'}]),'mixed');
});

test('multipart reports open SSE before POST, replay events once, and close the stream', async () => {
  const oldFetch=globalThis.fetch, oldSource=globalThis.EventSource, oldWindow=globalThis.window;
  const calls=[]; let instance; let collected=[];
  class Stream {
    listeners={}; closed=false;
    constructor(url){calls.push(['stream',url]);instance=this;queueMicrotask(()=>this.listeners.open?.forEach(fn=>fn({})));}
    addEventListener(name,callback){(this.listeners[name] ??= []).push(callback);}
    close(){this.closed=true;}
  }
  globalThis.EventSource=Stream; globalThis.window={setTimeout,clearTimeout};
  const event={runId:'run-test',seq:1,agent:'visual',type:'completed',source:'gemini',message:'Public description ready.'};
  globalThis.fetch=async(url,options)=>{
    if(url==='/api/runs')return Response.json({ok:true,value:{ticket:'synthetic-ticket'}});
    calls.push(['post',url]);
    assert.ok(options.body instanceof FormData);
    assert.equal(options.headers.get('content-type'),null);
    assert.match(options.headers.get('x-run-id'),/^run-[A-Za-z0-9_-]+$/);
    assert.equal(options.headers.get('authorization'),null);
    instance.listeners.agent.forEach(fn=>fn({data:JSON.stringify(event)}));
    return Response.json({ok:true,value:{runId:'run-test',aiMode:'live',events:[event],explanations:[],tasks:[],warnings:[],potentialOwners:[],recommendedCheckpoints:[]}});
  };
  try {
    for (const kind of ['lost','found']) {
      collected=[];const form=new FormData();form.set('description','Synthetic dark bag');form.set('image',new Blob(['synthetic image'],{type:'image/png'}),'synthetic.png');
      const result=await client.submitWithEvents(kind,form,incoming=>{collected=client.mergeEvents(collected,incoming);});
      assert.equal(result.aiMode,'live');assert.equal(collected.length,1);assert.ok(instance.closed);
      assert.match(calls.at(-2)[1],/events\?ticket=synthetic-ticket$/);assert.equal(calls.at(-2)[0],'stream');assert.deepEqual(calls.at(-1),['post',kind === 'lost' ? '/api/lost-reports' : '/api/found-items']);
    }
  } finally {globalThis.fetch=oldFetch;globalThis.EventSource=oldSource;globalThis.window=oldWindow;}
});

test('HTTP adapter preserves errors, staff identity and claim JSON without browser credentials', async () => {
  const oldFetch=globalThis.fetch;
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,'/api/claims/test/answers');assert.equal(options.headers.get('x-staff-id'),'staff-demo');
      assert.equal(options.headers.get('authorization'),null);assert.equal(options.headers.get('content-type'),'application/json');
      assert.deepEqual(JSON.parse(options.body),{answers:{question:'synthetic response'}});
      return Response.json({ok:true,value:{claim:{status:'under-review'}}});
    };
    const result=await client.post('/claims/test/answers',{answers:{question:'synthetic response'}},client.staffHeaders('staff-demo'));
    assert.equal(result.claim.status,'under-review');
    globalThis.fetch=async()=>Response.json({ok:false,error:[{message:'Invalid checkpoint.'},{message:'Choose a category.'}]},{status:400});
    await assert.rejects(()=>client.api('/found-items',{method:'POST',body:new FormData()}),/Invalid checkpoint. Choose a category./);
  } finally {globalThis.fetch=oldFetch;}
});

test('live intake, confidential verification and staff controls render without secret records', () => {
  const intake=renderToString(createElement(live.LiveReportForm,{mall,initialFloorId:'f3',initialStoreId:'rare-rabbit',claimantRef:'visitor-test',busy:false,onSubmit:async()=>{}}));
  assert.match(intake,/I found something/);assert.match(intake,/type="file"/);assert.match(intake,/multipart|Submit lost report/);assert.match(intake,/not published/);
  const claim=renderToString(createElement(live.LiveClaim,{item:recovery.demoItems[0],claimantRef:'visitor-test',onChanged:()=>{},initial:{claim:{id:'claim-demo',itemId:'demo-01',status:'challenge',message:'Use invented evidence.',attemptsRemaining:3,expiresAt:'2027-01-01'},prompts:[{id:'q',prompt:'Synthetic ownership question?',kind:'text'}]}}));
  assert.match(claim,/Checking the latest claim status/);assert.doesNotMatch(claim,/Synthetic ownership question|type="password"/);assert.doesNotMatch(claim,/value="synthetic response"/);
  const desk=renderToString(createElement(StaffDesk,{connected:true,onChanged:()=>{}}));
  assert.match(desk,/Recovery desk/);assert.match(desk,/Demo staff access/);
});

const foodCourt = await import(pathToFileURL(resolve(temporary,'foodCourt.mjs')));
test('all food court tables and restaurant counters route to their virtual zones without altering mall checkpoints',()=>{
  const layout=foodCourt.createFoodCourtLayout();const graph=foodCourt.foodCourtNavigation(layout);
  assert.equal(layout.tables.length,18);assert.equal(layout.zones.length,4);
  const mallIds=new Set(mall.floors.flatMap(floor=>floor.checkpoints.map(point=>point.id)));
  assert.ok(layout.zones.every(zone=>!mallIds.has(zone.id)));
  for(const [kind,entities] of [['table',layout.tables],['restaurant',layout.restaurants]]) for(const entity of entities) {
    const result=foodCourt.getFoodCourtRoute(graph,{kind,id:entity.id,label:entity.label ?? entity.name,zoneId:entity.zoneId});
    assert.ok(result.ok,`${entity.id}: ${result.ok ? '' : result.error.message}`);
    assert.deepEqual(result.value.segments.at(-1).points.at(-1),layout.zones.find(zone=>zone.id === entity.zoneId).marker);
  }
});
