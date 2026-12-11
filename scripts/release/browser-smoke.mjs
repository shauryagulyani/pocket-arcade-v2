import assert from 'node:assert/strict';
const {chromium}=await import(process.env.ARCADE_PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({executablePath:process.env.ARCADE_CHROMIUM || undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const url=process.env.ARCADE_SMOKE_URL || 'http://localhost:3000/';
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  const exceptions=[], failures=[];
  page.on('pageerror',e=>exceptions.push(e.message));
  page.on('console',m=>{ if(m.text().includes('violates the following Content Security Policy')) exceptions.push(m.text()); });
  const response=await page.goto(url);
  assert.equal(response.ok(),true);
  assert.match(await response.text(),/Loading the game library/);
  await page.getByRole('heading',{name:'Summit Circuit',exact:true}).waitFor();
  await page.getByRole('button',{name:'View Summit Circuit',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.view==='season');
  await page.getByRole('button',{name:'What’s New',exact:true}).click();
  await page.getByRole('heading',{name:'Pocket Arcade V8.4',exact:true}).waitFor();
  await page.evaluate(()=>show('menu'));
  page.setDefaultTimeout(20000);
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await page.evaluate(async()=>{
    const keys=await caches.keys();const cache=await caches.open(keys.find(key=>key.includes('8.4.0')));
    return !!await cache.match(new URL('build-webgl/vendor/three/three.module.js',location.href));
  }),false);
  const ids=await page.evaluate(()=>GAMES.map(game=>game.id));
  async function sweep(mode) {
    for(const id of ids) {
      try {
        await page.evaluate(id=>show(id),id);
        await page.waitForFunction(id=>document.body.dataset.view===id&&!document.querySelector('[data-game-retry]')
          && document.querySelector('#app').childElementCount>0 && !document.querySelector('#app').textContent.trim().startsWith('Loading game…'),id,{timeout:5000});
        if(['mtb-downhill','speed-trials','block-world','buildbattle'].includes(id)) {
          await page.waitForFunction(()=>!!document.querySelector('#app canvas'),undefined,{timeout:5000});
        }
      } catch(error) {
        failures.push([mode,id,await page.locator('#app').innerText().then(s=>s.slice(0,140))]);
      }
      await page.evaluate(()=>show('menu'));
    }
    }
  assert.equal(ids.length,30);
  await sweep('online shell');
  await page.evaluate(()=>{
    const wallet=arcadeWallet.state();
    wallet.coins=753;wallet.owned=['ocean'];
    store.d.saves.mtbDownhill={bike:'sprint',colour:'coral',decal:'stripe',ghost:true,records:{cedar:{sprint:{version:1,time:22,frames:[[0,0,0,0],[22,430,0,0]]}}}};
    store.d.best.mtbrider=841;store.save();
    show('settings');
  });
  await page.getByRole('button',{name:'Download offline games'}).click();
  await page.getByText('Offline games downloaded.').waitFor({timeout:20000});
  await context.setOffline(true);
  await page.reload();
  await sweep('offline shell');
  await page.getByRole('button',{name:'Play MTB Rider 3D',exact:true}).first().click();
  await page.getByRole('button',{name:'Start time trial'}).waitFor();
  await page.locator('[data-mtb-trail]').selectOption('cedar');
  await page.getByText(/Personal best 0:22.00/).waitFor();
  assert.equal(await page.locator('[data-mtb-bike]').inputValue(),'sprint');
  assert.equal(await page.locator('[data-mtb-colour]').inputValue(),'coral');
  assert.deepEqual(await page.evaluate(()=>[arcadeWallet.state().coins,arcadeWallet.state().owned,arcadeWallet.state().token,store.d.best.mtbrider]),[753,['ocean'],false,841]);
  await page.locator('[data-mtb-trail]').selectOption('pinewood');
  await page.locator('[data-mtb-mode]').selectOption('free');
  await page.getByRole('button',{name:'Start free ride'}).tap();
  const pedal=page.getByRole('button',{name:'Pedal'});
  await pedal.scrollIntoViewIfNeeded();
  const position=await pedal.boundingBox();
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:position.x+position.width/2,y:position.y+position.height/2}]});
  await page.waitForFunction(()=>Number.parseInt(document.querySelector('[data-mtb-speed]').textContent)>8);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.getByRole('button',{name:'Hold to rewind'}).waitFor();
  console.log({games:ids.length,launches:ids.length*2,failures,exceptions,offlineMobile:true});
  assert.deepEqual(exceptions,[]);
  assert.deepEqual(failures,[]);
} finally {await browser.close();}
