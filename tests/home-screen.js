// WebKit's documented iPhone Duo Safari viewport sizes, with zero and synthetic
// nonzero safe areas. This is not a substitute for a real Home Screen install.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('./lib/pw');
const {pageUrl,repo}=require('./lib/paths');
const base=pageUrl(repo(process.argv[2]))+'?now=2026-12-08T11:40';
const engine=process.env.AIP_PHONE_WEBKIT==='1'?webkit:chromium;
const cases=[
  ['Outer portrait',382,580,618,[22,32,20,0]],
  ['Outer landscape',594,368,406,[8,36,16,32]],
  ['Inner portrait',669,867,902,[24,0,24,0]],
  ['Inner landscape',951,585,620,[20,42,16,10]],
  ['Side-by-side window',385,571,609,[18,18,18,0]],
];
(async()=>{const b=await engine.launch();let fails=0;
try{
 for(const [name,w,minH,maxH,synthetic] of cases){
  for(const [height,inset] of [[minH,synthetic],[maxH,[0,0,0,0]]]){
   const c=await b.newContext({viewport:{width:w,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   await c.addInitScript(()=>{localStorage.setItem('aip2026-stars','["s187737","c187740"]');});
   const p=await c.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
   try{
    await p.goto(base+'#view=agenda&layout=calendar');
    await p.waitForFunction(()=>document.body.classList.contains('ready'));
    await p.evaluate(v=>['t','r','b','l'].forEach((side,i)=>document.documentElement.style.setProperty('--app-safe-'+side,v[i]+'px')),inset);
    const bounds=async sel=>{
     const l=p.locator(sel);await l.waitFor({state:'visible'});
     assert.ok(await l.evaluate((e,[t,r,b,l])=>{
      const p=e.getBoundingClientRect();
      return p.left>=l-1&&p.right<=innerWidth-r+1&&p.top>=t-1&&p.bottom<=innerHeight-b+1;
     },inset),sel+' extends beyond the available rectangle');
    };
    // Narrow/short Export is fixed; the wide tablet menu is anchored as usual.
    if(w<=720||height<=500){
     await p.locator('#exportBtn').tap();await bounds('#exportMenu');await p.keyboard.press('Escape');
    }
    await p.locator('#displayBtn').tap();await bounds('#displayDialog');
    await p.locator('#displayDialog .dlg-x').tap();
    await p.locator('#buildAgenda').tap();await bounds('#buildDialog');
    await bounds('.bd-foot');
    await p.locator('#bdClose').tap();
    await p.locator('#buildDialog').waitFor({state:'hidden'});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    assert.deepEqual(errors,[]);
    console.log('PASS',name,w+'×'+height,inset.some(Boolean)?'four-edge inset probe':'no inset');
   }catch(e){fails++;console.log('FAIL',name,w+'×'+height,e.message);}
   finally{await c.close();}
  }
 }
}finally{await b.close();}
console.log('FAILS',fails);process.exitCode=Number(Boolean(fails));
})().catch(e=>{console.error(e);process.exitCode=1});
