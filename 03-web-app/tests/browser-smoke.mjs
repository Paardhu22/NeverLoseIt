import {readFile} from 'node:fs/promises';
import {resolve, dirname, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

// Uses a local Playwright installation. Serving through interception avoids a network/server dependency.
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(workspace, 'dist');
const browser = await chromium.launch({headless:true, args:['--no-sandbox','--disable-dev-shm-usage'], ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {})});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1100}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Force the renderer's documented accessible SVG fallback for deterministic CI runs.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      return kind.startsWith('webgl') ? null : original.call(this, kind, ...args);
    };
  });
  await page.route('http://neverloseit.test/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const file = resolve(dist, pathname === '/' ? 'index.html' : pathname.slice(1));
    if (!file.startsWith(dist + '/')) return route.abort();
    try {await route.fulfill({body:await readFile(file),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[extname(file)] ?? 'application/octet-stream'});} catch {await route.abort();}
  });
  await page.goto('http://neverloseit.test/');
  await page.getByRole('main',{name:'Mall navigation'}).waitFor();
  await page.getByRole('navigation',{name:'Explore navigation'}).getByRole('button',{name:'Recover',exact:true}).click();
  await page.getByRole('heading',{name:'Explore & recover'}).waitFor();
  const mapRatio = await page.evaluate(() => document.querySelector('.map-space').getBoundingClientRect().width / innerWidth);
  assert.ok(mapRatio > .74 && mapRatio < .81, `Desktop map ratio: ${mapRatio}`);
  const floorRail = page.getByRole('navigation',{name:'Choose a floor'});
  assert.equal(await floorRail.getByRole('button',{name:'Floor 3',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByLabel('Search stores across all floors').fill('Rare');
  await page.locator('.search-results').getByRole('button',{name:/Rare Rabbit/}).click();
  await page.getByRole('button',{name:'Try the demo'}).click();
  await page.getByRole('heading',{name:'Your route',exact:true}).waitFor();
  await page.waitForFunction(() => document.querySelector('.floor-rail button[aria-label="Floor 2"]')?.getAttribute('aria-pressed') === 'true', undefined, {timeout:12000});
  await page.getByRole('button',{name:'Browse checkpoint items'}).click();
  await page.getByRole('heading',{name:'Black smartphone'}).waitFor();
  await page.getByRole('button',{name:'Bags',exact:true}).click();
  assert.equal(await page.getByRole('heading',{name:'Black smartphone'}).count(),0);
  await page.getByRole('heading',{name:'Brown handbag'}).waitFor();
  await page.getByRole('button',{name:'Electronics',exact:true}).click();
  await page.getByRole('heading',{name:'Wireless earbuds'}).waitFor();
  await page.getByRole('button',{name:'Other',exact:true}).click();
  await page.getByRole('heading',{name:'No items here yet'}).waitFor();
  await page.getByRole('button',{name:'All items',exact:true}).click();
  await page.getByRole('button',{name:'Get directions'}).click();
  await page.getByRole('button',{name:'Pause floor transitions'}).click();
  await page.getByRole('button',{name:'Play floor transitions'}).click();
  await page.waitForFunction(() => document.querySelector('.floor-rail button[aria-label="Floor 2"]')?.getAttribute('aria-pressed') === 'true', undefined, {timeout:12000});
  assert.equal(await floorRail.getByRole('button',{name:'Floor 2',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Browse checkpoint items'}).click();
  await page.getByRole('button',{name:/This could be mine:/}).first().click();
  await page.getByRole('button',{name:'Try verification demo'}).click();
  await page.getByRole('button',{name:'Simulate staff approval'}).click();
  await page.getByRole('heading',{name:'Demo handoff complete'}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Report a lost item',exact:true}).click();
  assert.equal(await page.getByLabel('Last seen floor').inputValue(),'f3');
  assert.equal(await page.getByLabel('Store (optional)').inputValue(),'rare-rabbit');
  await page.getByLabel('Describe your item').fill('Brown shoulder bag with a long strap');
  await page.getByRole('button',{name:'Save demo report'}).click();
  await page.getByRole('heading',{name:'Your demo reports'}).waitFor();
  await page.getByRole('button',{name:'Brown handbag'}).click();
  await page.getByRole('heading',{name:'Brown handbag'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Bags',exact:true}).getAttribute('aria-pressed'),'true');
  await page.screenshot({path:resolve(workspace,'tests/desktop.png'),fullPage:true});
  for (const width of [320,390,768]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),`Horizontal overflow at ${width}px`);
    await page.getByRole('button',{name:'Report a lost item',exact:true}).click();
    await page.getByRole('dialog').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),`Dialog overflow at ${width}px`);
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({width:390,height:844});
  const handle = page.getByRole('button',{name:'Expand or collapse recovery panel'});
  await handle.click();
  await page.locator('.context-panel[data-snap="full"]').waitFor();
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width/2, box.y + box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width/2, box.y + 115, {steps:8});
  await page.mouse.up();
  await page.locator('.context-panel[data-snap="peek"]').waitFor();
  await page.screenshot({path:resolve(workspace,'tests/mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('PASS: search, cross-floor state/playback, category filtering and empty state, recovery simulation, report origin/candidates, responsive overflow, dialogs; no runtime errors.');
} finally {await browser.close();}
