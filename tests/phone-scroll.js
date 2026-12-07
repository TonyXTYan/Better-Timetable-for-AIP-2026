// Native Chromium touch: the visible toolbar stays stable through a drag
// and its coast, then folds once. Reversing direction keeps the day visible.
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
        await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
        await p.waitForFunction(()=>!TB.on&&!TB.anim&&getComputedStyle(stickyWrap).clipPath==='none');
        assert.deepEqual(errs,[]);
        console.log('PASS',name,'touch fold, quick reversal and return to top');
      }catch(e){fails++;console.log('FAIL',name,e.message)}
      finally{await c.close()}
    }
  } finally {await b.close()}
  console.log('FAILS',fails);process.exitCode=Number(Boolean(fails));
})().catch(e=>{console.error(e);process.exitCode=1});
