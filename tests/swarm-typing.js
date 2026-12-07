const assert = require('node:assert/strict');
const { chromium, webkit } = require('./lib/pw');
const { pageUrl, repo } = require('./lib/paths');
const url = pageUrl(repo(process.argv[2])) + '?now=2026-12-08T11:40';
const wk = process.env.AIP_PHONE_WEBKIT === '1';
(async () => {
  const b = await (wk ? webkit : chromium).launch(!wk && process.env.AIP_CHROME ? {executablePath:process.env.AIP_CHROME} : {});
  try {
    for (const [width,height,motion] of [[1280,960,'no-preference'],[320,600,'no-preference'],[390,844,'reduce']]){
      const c = await b.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,reducedMotion:motion});
      const p=await c.newPage(), errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url);await p.waitForFunction(()=>document.body.classList.contains('ready'));
      const plain = await p.evaluate(() => {
        const el=document.querySelector('.sub-full');
        if (innerWidth > 600) el.append(' A deliberately long example should keep its links, spacing, and the same wrapping while the cursor types it. It can be longer than the old limit.');
        return el.innerHTML;
      });
      // Same footer control, but no forced scroll to its location during the test.
      await p.evaluate(()=>{document.getElementById('swarmEggBtn').click();});
      if (motion==='reduce'){
        await p.waitForFunction(()=>!swarmEgg.running && !document.querySelector('.swarm-egg-fade'));
        assert.equal(await p.locator('.swarm-field-note, .swarm-egg').count(),0);
        assert.deepEqual(errors,[]);
        await c.close();
        console.log('PASS Reduce Motion skips cursors and typing');
        continue;
      }
      if (width>600 && await p.evaluate(()=>typeof Highlight==='function' && !!CSS.highlights)){
        await p.waitForFunction(()=>{
          const sub=document.querySelector('.sub-full'), r=CSS.highlights.get('swarm-untyped');
          return r && [...r].some(a=>sub.contains(a.startContainer) && sub.contains(a.endContainer));
        },null,{timeout:8000});
        assert.equal(await p.locator('.sub-full').innerHTML(),plain);
      }
      const note=p.locator('.swarm-field-note'), line=note.locator('.swarm-field-line');
      await note.waitFor({state:'visible',timeout:10000});
      await p.waitForFunction(()=>{
        const line=document.querySelector('.swarm-field-line');
        return line && line.textContent.length>15 && line.querySelector('.swarm-field-caret');
      },null,{timeout:4000});
      const partial=await line.innerText();
      assert.ok(partial.length<100, 'typing must be gradual');
      const dims=await note.evaluate(e=>{
        const r=e.getBoundingClientRect();
        return {left:r.left,right:r.right,height:r.height,view:innerWidth,expected:e.querySelector('p>span').textContent};
      });
      assert.ok(dims.left>=0 && dims.right<=dims.view && dims.height<height*.45);
      assert.ok(dims.expected.length>110 && dims.expected.startsWith(partial));
      if (width>600) {
        await p.waitForFunction(()=>document.querySelector('.swarm-field-line') &&
          !document.querySelector('.swarm-field-caret'),null,{timeout:6500});
        assert.equal(await line.textContent(),dims.expected);
        await p.waitForFunction(()=>document.getElementById('swarmLive').textContent.includes('Field note:'));
      }
      if(width<600) await p.touchscreen.tap(4,Math.round(height/2)); else await p.keyboard.press('Escape');
      await note.waitFor({state:'detached',timeout:2000});
      await p.waitForFunction(()=>!swarmEgg.running && !window.CSS.highlights?.has('swarm-untyped'));
      assert.equal(await p.locator('.sub-full').innerHTML(),plain);
      assert.equal(await p.evaluate(()=>document.querySelector('dialog[open]')?.id || null),null);
      assert.deepEqual(errors,[]);
      if (width>600){
        await p.evaluate(()=>document.getElementById('swarmEggBtn').click());
        await note.waitFor({state:'visible',timeout:10000});
        const next = await note.locator('p>span').first().textContent();
        assert.notEqual(next,dims.expected,'the next run should write a different field note');
        await p.keyboard.press('Escape');
        await p.waitForFunction(()=>!swarmEgg.running);
      }
      await c.close();
      console.log('PASS',width,'long field note, stable wrapping and clean escape');
    }
  } finally { await b.close(); }
  console.log('ALL PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
