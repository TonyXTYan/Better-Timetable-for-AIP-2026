// Build my agenda: the expand button. At a desktop size the pop-up opens at its usual size, the
// button fills the screen (more columns of sessions, nothing overlapping the title or the close
// button), reopening keeps it, the same button goes back, the keyboard works, Escape closes; on a
// phone or a short landscape window, where the pop-up already fills the screen, there is no button.
// usage: node tests/buildfull.js [repoDir]
const { chromium } = require('./lib/pw');
const { pageUrl, repo: repoOf } = require('./lib/paths');
const R = repoOf(process.argv[2]);
(async()=>{
  const b=await chromium.launch({channel:'chromium'});const out=[];let fails=0;const ok=(n,c,i='')=>{if(!c)fails++;out.push((c?'PASS ':'FAIL ')+n+(i?' — '+i:''))};
  for (const [name,vp,mobile] of [['d1280',{width:1280,height:800},false],['d1000',{width:1000,height:700},false],['phone',{width:390,height:844},true],['land',{width:844,height:390},true]]){
    const ctx=await b.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
    const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.goto(pageUrl(R)+'?now=2026-11-26T15:00');await p.waitForTimeout(600);
    await p.evaluate(()=>openBuild());await p.waitForTimeout(700);
    const info=()=>p.evaluate(()=>{const d=document.getElementById('buildDialog'),r=d.getBoundingClientRect(),f=document.getElementById('bdFull'),fr=f.getBoundingClientRect(),c=document.getElementById('bdClose').getBoundingClientRect(),cs=getComputedStyle(f);
      return {w:Math.round(r.width),h:Math.round(r.height),vis:cs.display!=='none',label:f.getAttribute('aria-label'),full:d.classList.contains('bd-full'),overlap:cs.display!=='none'&&!(fr.right<=c.left||fr.left>=c.right),cols:getComputedStyle(document.querySelector('.bd-cards')||document.body).gridTemplateColumns.split(' ').length,titleOverlap:(()=>{const t=document.querySelector('.bd-titles').getBoundingClientRect();return cs.display!=='none'&&t.right>fr.left+1&&t.top<fr.bottom&&t.bottom>fr.top})()}});
    const a=await info();
    if(name==='phone'||name==='land'){ok(name+' no button when already full',!a.vis,JSON.stringify(a));}
    else{
      ok(name+' button visible, label',a.vis&&a.label==='Fill the screen',JSON.stringify(a));ok(name+' no overlap with close/title',!a.overlap&&!a.titleOverlap);
      await p.click('#bdFull');await p.waitForTimeout(900);const e=await info();
      ok(name+' expanded fills window',e.full&&e.w===vp.width&&e.h===vp.height&&e.label==='Back to the pop-up size',JSON.stringify(e));
      ok(name+' more columns or same',e.cols>=a.cols,a.cols+'->'+e.cols);
      await p.keyboard.press('ArrowRight');await p.waitForTimeout(600);
      await p.click('#bdClose');await p.waitForTimeout(500);await p.evaluate(()=>openBuild());await p.waitForTimeout(700);
      const r=await info();ok(name+' reopen keeps expanded',r.full&&r.w===vp.width,JSON.stringify(r));
      await p.click('#bdFull');await p.waitForTimeout(900);const back=await info();ok(name+' back to pop-up',!back.full&&back.w===a.w&&back.h===a.h&&back.label==='Fill the screen',JSON.stringify(back));
      // keyboard
      await p.focus('#bdFull');await p.keyboard.press('Enter');await p.waitForTimeout(900);ok(name+' keyboard Enter expands',(await info()).full);
      await p.keyboard.press('Escape');await p.waitForTimeout(500);ok(name+' Escape closes',await p.evaluate(()=>!document.getElementById('buildDialog').open));
    }
    ok(name+' no page errors',errs.length===0,errs.join('|'));
    await ctx.close();
  }
  // the change is animated: by default the named dialog (bdlg) is carried from its old box to its new
  // one (a group animation); with reduced motion only the whole page fades (no group animation),
  // and the name is gone once it is over
  for (const rm of ['no-preference', 'reduce']){
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: rm });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(pageUrl(R) + '?now=2026-11-26T15:00');
    await p.waitForTimeout(600);
    await p.evaluate(() => openBuild());
    await p.waitForTimeout(700);
    const seen = async () => p.evaluate(() => new Promise(res => {
      const out = { kind: null, anims: [] };
      document.getElementById('bdFull').click();
      let n = 0;
      const tick = () => {
        n++;
        if (document.documentElement.dataset.viewTx) out.kind = document.documentElement.dataset.viewTx;
        for (const a of document.getAnimations()) if (a.effect && a.effect.pseudoElement && !out.anims.includes(a.effect.pseudoElement)) out.anims.push(a.effect.pseudoElement);
        if (n < 40) requestAnimationFrame(tick); else res(out);
      };
      requestAnimationFrame(tick);
    }));
    const a = await seen();
    await p.waitForTimeout(700);
    const c = await seen();
    await p.waitForTimeout(700);
    const left = await p.evaluate(() => ({ name: buildDialog.style.viewTransitionName, kind: document.documentElement.dataset.viewTx || '' }));
    const group = x => x.anims.some(n => n.includes('(bdlg)') && n.startsWith('::view-transition-group'));
    if (rm === 'reduce') ok('reduced motion: expand and collapse only fade the page', a.kind === 'bdfade' && c.kind === 'bdfade' && !group(a) && !group(c) && a.anims.some(n => n.includes('(root)')), JSON.stringify([a, c]));
    else ok('expand and collapse morph the dialog (group bdlg animates)', a.kind === 'bdfull' && c.kind === 'bdfull' && group(a) && group(c), JSON.stringify([a, c]));
    ok(rm + ': the name and the kind are cleared afterwards', !left.name && !left.kind, JSON.stringify(left));
    ok(rm + ': no page errors from the change', errs.length === 0, errs.join('|'));
    await ctx.close();
  }
  console.log(out.join('\n'));await b.close();console.log('FAILS',fails);process.exit(fails?1:0);
})();
