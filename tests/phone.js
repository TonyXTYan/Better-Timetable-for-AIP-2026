// Real touch-sized viewport, reduced motion and expanded phone controls.
// AIP_PHONE_WEBKIT=1 runs the same checks in WebKit; an optional Chromium
// executable lets the test run in an environment with a preinstalled browser.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const base = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40';
const fixture = ['s187737','c187740','c187610','s187549','s187506'];
const views = ['', '#day=2026-12-08&layout=calendar&orient=h', '#day=2026-12-08&layout=calendar&orient=v',
  '#day=all&layout=calendar', '#view=participants', '#view=agenda',
  '#view=agenda&day=2026-12-08&layout=calendar&orient=h', '#view=agenda&day=2026-12-08&layout=calendar&orient=v'];
const E = process.env;
const useWebKit = E.AIP_PHONE_WEBKIT === '1';
const dimensions = [[320,568,''],[320,568,'xl'],[390,844,''],[390,844,'xl'],[667,375,'xl'],[844,390,'xl']];
const wait = page => page.waitForFunction(() => document.body.classList.contains('ready'));

(async () => {
  const browser = await (useWebKit ? webkit : chromium).launch(!useWebKit && E.AIP_CHROME ? {executablePath:E.AIP_CHROME} : {});
  const failures = [];
  async function check(name, fn){
    try { await fn(); console.log('PASS',name); }
    catch(e) { failures.push(name); console.log('FAIL',name,e.message); }
  }
  async function within(page, selector){
    await page.locator(selector).waitFor({state:'visible',timeout:2000});
    assert.ok(await page.locator(selector).evaluate(el => {
      const b = el.getBoundingClientRect();
      return b.left >= -1 && b.right <= document.documentElement.clientWidth+1 &&
             b.top >= -1 && b.bottom <= window.innerHeight+1;
    }), selector+' is clipped outside the viewport');
  }
  try {
    for (const [width,height,text] of dimensions){
      const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce',colorScheme:text?'dark':'light'});
      await ctx.addInitScript(([stars,text])=>{
        localStorage.setItem('aip2026-stars',JSON.stringify(stars));
        localStorage.setItem('aip2026-display',JSON.stringify({text}));
      },[fixture,text]);
      const page=await ctx.newPage(), errors=[];
      page.setDefaultTimeout(5000);
      page.on('pageerror',err=>errors.push(err.message));
      const title=width+'×'+height+(text?' XL':'');
      for (const view of views){
        await check(title+' '+(view||'program list'),async()=>{
          await page.goto(base+view);await wait(page);
          const actual=await page.evaluate(()=> ({
            scope:document.querySelector('#scheduleScope [aria-pressed="true"]')?.dataset.scope,
            layout:document.querySelector('#scheduleLayout [aria-pressed="true"]')?.dataset.layout,
            day:document.querySelector('#daytabs [aria-pressed="true"]')?.dataset.day,
            width:document.documentElement.clientWidth,
            scroll:document.documentElement.scrollWidth,
            off:[...document.querySelectorAll('.schedule-nav button,.controls button,#buildAgenda,#exportBtn')]
              .filter(el=>el.getClientRects().length).filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.left<-1||r.right>document.documentElement.clientWidth+1)}).map(el=>el.id||el.textContent.trim())
          }));
          assert.equal(actual.scope,new URLSearchParams(view.slice(1)).get('view')||'program');
          if(actual.scope!=='participants')assert.equal(actual.layout,view.includes('calendar')?'calendar':'list');
          assert.ok(actual.scroll<=actual.width+1,JSON.stringify(actual));
          assert.deepEqual(actual.off,[]);
          if(view.includes('day=all')) assert.equal(actual.day,'all');
        });
      }
      if (text && width<=667) {
        await check(title+' Export stays in view and every action is reachable',async()=>{
          await page.goto(base+'#view=agenda&layout=calendar');await wait(page);
          await page.locator('#exportBtn').tap();await within(page,'#exportMenu');
          const last=page.locator('#clearAgenda');
          await last.scrollIntoViewIfNeeded();
          assert.ok(await last.evaluate(el=>{const b=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();return b.bottom<=p.bottom+1&&b.top>=p.top-1;}));
          await page.keyboard.press('Escape');await page.locator('#exportMenu').waitFor({state:'hidden'});
          assert.ok(await page.locator('#exportBtn').evaluate(el=>document.activeElement===el));
        });
        await check(title+' Streams controls remain reachable',async()=>{
          await page.goto(base);await wait(page);
          await page.locator('#filterBtn').tap();await within(page,'#filterPanel');
          for(const id of ['filterAll','filterNone','filterReset']){
            const btn=page.locator('#'+id);
            await btn.scrollIntoViewIfNeeded();
            assert.ok(await btn.evaluate(e=>{const b=e.getBoundingClientRect(),p=e.closest('.filter-panel').getBoundingClientRect();return b.left>=p.left-1&&b.right<=p.right+1;}),id);
          }
          await page.locator('#filterNone').tap();
          await page.locator('#filterAll').tap();
        });
        await check(title+' agenda builder opens and closes with touch',async()=>{
          await page.goto(base+'#view=agenda');await wait(page);
          await page.locator('#buildAgenda').tap();await within(page,'#buildDialog');
          await page.locator('#bdClose').tap();await page.locator('#buildDialog').waitFor({state:'hidden'});
        });
      }
      if (width===390 && !text) {
        await check(title+' minimap cancellation, foreign pointer and horizontal drag',async()=>{
          await page.goto(base+'#day=2026-12-08&layout=calendar&orient=h'); await wait(page);
          assert.ok(await page.locator('.hz-map').first().evaluate(m=>{
            const mstyle=getComputedStyle(m).touchAction;
            const vp=m.closest('.hz-day').querySelector('.hz-vp');
            const r=m.getBoundingClientRect();
            const x=r.right-8,y=r.top+r.height/2;
            const fire=(el,type,id,x1,y1,primary=true)=>el.dispatchEvent(new PointerEvent(type,
              {bubbles:true,cancelable:true,pointerType:'touch',isPrimary:primary,pointerId:id,clientX:x1,clientY:y1}));
            vp.scrollLeft=0;
            fire(m,'pointerdown',41,x,y);fire(m,'pointercancel',41,x,y+35);
            if(vp.scrollLeft!==0 || !mstyle.includes('pan-y') || !mstyle.includes('pinch-zoom'))return false;
            fire(m,'pointerdown',42,x,y);fire(m,'pointerup',43,x,y,false);
            if(vp.scrollLeft!==0)return false;
            fire(m,'pointermove',42,x-18,y+1);fire(m,'pointerup',42,x-18,y+1);
            return vp.scrollLeft>0;
          }));
        });
        await check(title+' Fade is opacity-only and switching to Reduce settles it',async()=>{
          await page.goto(base+'#day=2026-12-08&layout=calendar&orient=v'); await wait(page);
          // WebKit's Playwright media override does not update an existing
          // MediaQueryList. Exercise the app's setting on WebKit, and a live
          // system preference change on Chromium (both start with Reduce).
          if (useWebKit) await page.evaluate(()=>setDisplay('motion','full'));
          else await page.emulateMedia({reducedMotion:'no-preference'});
          assert.deepEqual(await page.evaluate(()=>{
            display.vx='fade'; display.speed='xslow';
            const d=vtDayStep(1); if(d<0)return {ghost:false,transform:true};
            vtSlideTo(d);
            const src=[...document.querySelectorAll('.vt-day,.vt-ghost')].flatMap(e=>e.getAnimations());
            return {ghost:!!document.querySelector('.vt-ghost'),transform:src.some(a=>a.effect.getKeyframes().some(x=>x.transform))};
          }),{ghost:true,transform:false});
          if (useWebKit) await page.evaluate(()=>setDisplay('motion','reduce'));
          else await page.emulateMedia({reducedMotion:'reduce'});
          await page.waitForFunction(()=>!document.querySelector('.vt-ghost')&&!document.querySelector('.vt-sliding'),{},{timeout:1000});
        });
      }
      await check(title+' no app exceptions',()=>assert.deepEqual(errors,[]));
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log('FAILS',failures.length);
  process.exitCode=Number(Boolean(failures.length));
})().catch(e=>{console.error(e);process.exitCode=1});
