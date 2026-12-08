// Exercises the actual HTTP server on a fresh in-memory store. Only synthetic inputs leave the browser.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {preview,createServer as createVite} from 'vite';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';

const root=fileURLToPath(new URL('../',import.meta.url));
const probe=createServer().listen(0,'127.0.0.1');
await once(probe,'listening');
const port=probe.address().port;
await new Promise(resolve=>probe.close(resolve));
const target='http://127.0.0.1:'+port;
const authPort=Number(process.env.AUTH_TEST_PORT);
const firestorePort=Number(process.env.FIRESTORE_TEST_PORT);
// Must match the project the Auth/Firestore emulators were started with (see 02-recovery-logic "emulators").
const project=process.env.FIREBASE_TEST_PROJECT ?? 'demo-neverloseit';
const authenticated=Boolean(authPort);
for(const value of [authPort,firestorePort]) if(value) assert.ok(Number.isInteger(value)&&value>0&&value<=65535);
async function newAccount(){
  const email=randomUUID()+'@example.invalid',password=randomUUID();
  const response=await fetch('http://127.0.0.1:'+authPort+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})
  });
  assert.ok(response.ok,'Local Auth emulator could not create test account');
  return {email,password,uid:(await response.json()).localId};
}
const staff=authenticated ? await newAccount() : undefined;
const customer=authenticated ? await newAccount() : undefined;
const title='Violet canvas satchel '+randomUUID().slice(0,8);
const description=title+' with geometric quilting';
let child,server,browser;
async function startApi(){
  child=spawn(process.execPath,['--import','./server/register.mjs','server/main.ts'],{
    cwd:fileURLToPath(new URL('../../02-recovery-logic/',import.meta.url)),
    env:{PATH:process.env.PATH,AI_MODE:'mock',PORT:String(port),HOST:'127.0.0.1',
      AUTH_MODE:authenticated?'firebase':'demo',PERSISTENCE:firestorePort?'firestore':'memory',SEED_DEMO_DATA:'false',
      FIREBASE_PROJECT_ID:project, ...(authenticated?{FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:'+authPort,STAFF_UIDS:staff.uid}:{}),
      ...(firestorePort?{FIRESTORE_EMULATOR_HOST:'127.0.0.1:'+firestorePort}:{})},stdio:'ignore'
  });
  for(let i=0;i<200;i++){
    if(child.exitCode!==null)throw new Error('Isolated recovery service exited');
    if(await fetch(target+'/api/health').then(r=>r.ok).catch(()=>false))return;
    await delay(100);
  }
  throw new Error('Timed out waiting for isolated API');
}
try {
  await startApi();
  if(authenticated){
    const env={FIREBASE_API_KEY:'demo-key',FIREBASE_AUTH_DOMAIN:'localhost',FIREBASE_PROJECT_ID:project,FIREBASE_APP_ID:'demo-app',AUTH_EMULATOR_PORT:String(authPort)};
    server=await createVite({configFile:false,root,plugins:[(await import('@vitejs/plugin-react')).default()],server:{host:'127.0.0.1',port:0,proxy:{'/api':target}},
      define:Object.fromEntries(Object.entries(env).map(([k,v])=>['import.meta.env.VITE_'+k,JSON.stringify(v)]))});
    await server.listen();
  }else server=await preview({configFile:false,root,build:{outDir:'dist-demo'},preview:{host:'127.0.0.1',port:0,proxy:{'/api':target}}});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const page=await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.addInitScript(()=>{window.WebGLRenderingContext=undefined;});
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  const button=name=>page.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog');
  async function signIn(user){
    await page.getByLabel('Email',{exact:true}).fill(user.email);
    await page.getByLabel('Password',{exact:true}).fill(user.password);
    await button('Sign in').click();
    await button('Sign out').waitFor();
  }
  if(authenticated){
    await button('Explore without signing in').click();
    await page.getByRole('main',{name:'Mall navigation'}).waitFor();
    assert.equal(await button('Staff').count(),0);
    await button('Sign in').click();
    await signIn(staff);
  }
  await button('Studio').click();
  await button('Publish current tab layout to recovery service').click();
  await page.getByText('Current layout saved to the recovery service.').waitFor();
  await button('Explore').click();
  await button('Report').click();
  await button('I found something').click();
  await page.getByLabel('Item name (optional)').fill(title);
  await page.getByLabel('Public description').fill(description);
  await page.getByLabel('Recovery checkpoint').selectOption('f3-cp1');
  await page.getByText('Private ownership clues (optional)').click();
  await page.getByLabel('Ownership question 1').fill('What is inside the small compartment?');
  await page.getByLabel('Confidential answer 1').fill('paper telescope');
  await page.getByLabel('Ownership question 2').fill('What is stitched into the lining?');
  await page.getByLabel('Confidential answer 2').fill('tiny acorn');
  await button('Submit found item').click();
  await page.getByRole('heading',{name:'Your reports'}).waitFor();
  await page.keyboard.press('Escape');
  if(authenticated){
    await button('Sign out').click();
    const published=page.waitForResponse(response=>response.url().endsWith('/api/mall') && response.request().method()==='GET');
    await signIn(customer);
    const layout=await (await published).json();
    assert.equal(layout.value.published,true);
    assert.equal(layout.value.mall.floors.length,4);
    assert.equal(await button('Staff').count(),0);
  }
  await button('Report').click();
  await page.getByLabel('Describe your item').fill(description);
  await page.getByLabel('Item photo (optional)').setInputFiles(fileURLToPath(new URL('../public/mock-items/brown-leather-handbag.webp',import.meta.url)));
  await dialog.getByRole('combobox',{name:/Category/}).selectOption('bags');
  await page.getByLabel('Store (optional)').selectOption('rare-rabbit');
  await button('Find my item').click();
  await dialog.locator('.match-result').first().waitFor();
  assert.match(await dialog.locator('.match-result').first().innerText(),/Violet canvas satchel/i);
  assert.match(await dialog.innerText(),/Photo analysis/);
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/claims/*',async route=>{await pending;await route.continue();},{times:1});
  await button('Verify ownership').first().click();
  await page.getByText('Checking the latest claim status…').waitFor();
  assert.equal(await dialog.locator('input[type=password]').count(),0);
  release();
  await page.getByLabel('What is inside the small compartment?').fill('paper telescope');
  await page.getByLabel('What is stitched into the lining?').fill('tiny acorn');
  await button('Submit confidential answers').click();
  await page.getByText('Staff are reviewing your claim').waitFor();
  await page.keyboard.press('Escape');
  if(authenticated){await button('Sign out').click();await signIn(staff);}
  await button('Staff').click();
  await button('Approve claim').click();
  await page.getByRole('checkbox').check();
  await button('Confirm item handoff').click();
  await page.getByText('Item handed over. Inventory and tasks updated.').waitFor();
  if(authenticated){
    await button('Sign out').click();
    await button('Sign in').waitFor();
    if(firestorePort){
      const stopped=once(child,'exit');child.kill();await stopped;await startApi();
    }
    await signIn(customer);
    await page.reload();
    await page.getByRole('button',{name:/My reports/}).click();
    await dialog.getByText(description,{exact:true}).waitFor();
    const latest=dialog.getByRole('article').filter({hasText:'Item returned'}).first();
    await latest.getByRole('button',{name:'Mark as read'}).click();
    await latest.getByRole('button',{name:'Mark as read'}).waitFor({state:'detached'});
    await dialog.getByText(/returned|handed over/i).first().waitFor();
    console.log('Passed authenticated customer/staff workflow, restored session, saved reports and notifications'+(firestorePort?' after backend restart on Firestore emulator.':'.'));
  }
  console.log('Passed real local HTTP upload, mock analysis, ranked report, refreshed challenge, staff approval and handoff.');
} finally {
  await browser?.close();
  await server?.close();
  child?.kill();
}
