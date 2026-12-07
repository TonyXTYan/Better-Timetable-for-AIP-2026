// Native Chromium touch: the visible toolbar stays stable through a drag
// and its coast, then folds once. Slow scroll does not open it; a fast swipe does.
const assert = require('node:assert/strict');
const { chromium } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const base=pageUrl(repo(process.argv[2]))+'?now=2026-12-08T11:40';
(async()=>{
  const b=await chromium.launch(process.env.AIP_CHROME?{executablePath:process.env.AIP_CHROME}:{});
  let fails=0;
  try {
    for(const [name, route, selected] of [
      ['List','day=2026-12-08','2'],
      ['Vertical','day=2026-12-08&layout=calendar&orient=v','2'],
      ['Horizontal','day=2026-12-08&layout=calendar&orient=h','2'],
      ['Whole week','day=all&layout=calendar','all'],
      ['Participants','view=participants',null],
    ]){
      const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
      try{
        await p.goto(base+'#'+route);
        await p.waitForFunction(()=>document.body.classList.contains('ready'));
        await p.evaluate(()=>scrollTo({top:programTop()+370,behavior:'instant'}));
        await p.waitForTimeout(230);
        const start=await p.evaluate(()=>({y:scrollY,h:Math.round(stickyWrap.getBoundingClientRect().height)}));
        const cd=await c.newCDPSession(p);
        const touch=(type,x,y)=>cd.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});
        await touch('touchStart',203,745);
        for(let i=1;i<=12;i++){await touch('touchMove',203,745-i*15);await p.waitForTimeout(18)}
        await p.waitForTimeout(200);
        const finger=await p.evaluate(()=>({y:scrollY,compact:TB.on,anim:!!TB.anim}));
        assert.ok(finger.y>start.y+70,JSON.stringify({start,finger}));
        assert.equal(finger.compact,false,'toolbar folded while the finger was down');
        assert.equal(finger.anim,false,'toolbar animated over an active drag');
        await touch('touchEnd');
        await p.waitForFunction(()=>TB.on && !TB.anim,null,{timeout:2600});
        const collapsed=await p.evaluate(()=>({h:Math.round(stickyWrap.getBoundingClientRect().height),
          slot:stickyWrap.getBoundingClientRect().height+parseFloat(stickyWrap.style.marginBottom||0),
          chosen:document.querySelector('#daytabs [aria-pressed="true"]')?.dataset.day}));
        assert.ok(collapsed.h<start.h-35);
        assert.ok(Math.abs(collapsed.slot-start.h)<3,JSON.stringify({start,collapsed}));
        if(selected!==null) assert.equal(collapsed.chosen,selected);
        await touch('touchStart',203,505);
        // A brief reversal under the unfold threshold does not flash the full bar.
        await touch('touchMove',203,520);await p.waitForTimeout(30);
        await touch('touchMove',203,508);await touch('touchEnd');
        await p.waitForTimeout(220);
        assert.ok(await p.evaluate(()=>TB.on&&!TB.anim));
        // A sub-slop correction can also be a tap on a session. Dismiss its
        // details before testing the scrolling page behind it.
        if (await p.locator('dialog[open]').count()){
          await p.keyboard.press('Escape');
          await p.waitForFunction(()=>!document.querySelector('dialog[open]'));
        }
        await p.evaluate(()=>scrollTo({top:programTop()+740,behavior:'instant'}));
        await p.waitForTimeout(240);
        const ySlow=await p.evaluate(()=>scrollY);
        const hit=await p.evaluate(()=>document.elementFromPoint(100,565)?.outerHTML.slice(0,105));
        await touch('touchStart',100,565);
        for(let i=1;i<=14;i++){await touch('touchMove',100,565+i*13);await p.waitForTimeout(43)}
        await p.waitForTimeout(120); // no fast momentum at release
        await touch('touchEnd');
        await p.waitForTimeout(230);
        const slow=await p.evaluate(()=>({y:scrollY,folded:TB.on,anim:!!TB.anim,fast:tbFastUp}));
        assert.ok(slow.y < ySlow-90, JSON.stringify({ySlow,slow,hit}));
        assert.ok(slow.folded && !slow.anim && !slow.fast, 'slow upward browsing opened the toolbar');

        // A deliberate upward swipe opens after release, well below the
        // separate near-top boundary. A hold before release removes coasting
        // so we also test preserving the qualified swipe until the finger lifts.
        const yFast=slow.y;
        await touch('touchStart',100,480);
        for(let i=1;i<=5;i++){await touch('touchMove',100,480+i*62);await p.waitForTimeout(13)}
        await p.waitForTimeout(150);
        const swipe=await p.evaluate(()=>({y:scrollY,top:programTop(),folded:TB.on,anim:!!TB.anim,fast:tbFastUp}));
        assert.ok(swipe.y<yFast-150 && swipe.y>swipe.top+8, JSON.stringify({yFast,swipe}));
        assert.ok(swipe.folded && !swipe.anim && swipe.fast, JSON.stringify(swipe));
        await touch('touchEnd');
        await p.waitForFunction(()=>!TB.on && !TB.anim,null,{timeout:2600});

        // Fold once more and independently verify the normal top-of-page reset.
        await touch('touchStart',203,740);
        for(let i=1;i<=8;i++){await touch('touchMove',203,740-i*15);await p.waitForTimeout(24)}
        await p.waitForTimeout(150);
        await touch('touchEnd');
        await p.waitForFunction(()=>TB.on && !TB.anim,null,{timeout:2600});
        await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
        await p.waitForFunction(()=>!TB.on&&!TB.anim&&getComputedStyle(stickyWrap).clipPath==='none');
        assert.deepEqual(errs,[]);
        console.log('PASS',name,'slow browsing, fast swipe and return to top');
      }catch(e){fails++;console.log('FAIL',name,e.message)}
      finally{await c.close()}
    }
    const desktop=await b.newContext({viewport:{width:1280,height:800}});
    try {
      const p=await desktop.newPage();
      await p.goto(base+'#day=2026-12-08');
      await p.waitForFunction(()=>document.body.classList.contains('ready'));
      await p.evaluate(()=>scrollTo({top:programTop()+1200,behavior:'instant'}));
      await p.mouse.move(350,620);
      await p.mouse.wheel(0,250);
      await p.waitForFunction(()=>TB.on && !TB.anim);
      const y=()=>p.evaluate(()=>scrollY);
      const folded=()=>p.evaluate(()=>TB.on && !TB.anim);
      const before=await y();
      // A single large pixel-mode notch is intentionally worse than a normal
      // mouse wheel and must not pass as a trackpad stream.
      await p.mouse.wheel(0,-180);
      await p.waitForTimeout(330);
      assert.ok(await y()<before-100);
      assert.ok(await folded(),'one wheel notch opened the toolbar');
      // Widely spaced line/page inputs must never make a burst; these are
      // synthetic because Playwright emits pixel-mode native wheel events.
      assert.ok(await p.evaluate(()=>{
        const ev = (mode, dy) => window.dispatchEvent(new WheelEvent('wheel',{deltaMode:mode,deltaY:dy}));
        ev(1,3); ev(1,-3);
        if (tbWheelBurst) return false;
        ev(2,1); ev(2,-1);
        return !tbWheelBurst;
      }));
      const slow=await y();
      for(let i=0;i<8;i++){ await p.mouse.wheel(0,-18); await p.waitForTimeout(65); }
      await p.waitForTimeout(220);
      assert.ok(await y()<slow-90);
      assert.ok(await folded(),'slow wheel browsing opened the toolbar');
      const fast=await y();
      for(let i=0;i<8;i++){ await p.mouse.wheel(0,-55); await p.waitForTimeout(13); }
      await p.waitForFunction(()=>!TB.on&&!TB.anim,null,{timeout:2600});
      assert.ok(await p.evaluate(fast=>scrollY<fast-180 && scrollY>programTop()+8,fast));
      console.log('PASS desktop wheel notch, slow scroll and trackpad-style burst');
    }catch(e){fails++;console.log('FAIL desktop',e.message)}
    finally{await desktop.close()}
  } finally {await b.close()}
  console.log('FAILS',fails);process.exitCode=Number(Boolean(fails));
})().catch(e=>{console.error(e);process.exitCode=1});
