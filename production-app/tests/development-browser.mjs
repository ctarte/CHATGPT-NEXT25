import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base='https://gkscvibcubqkzehvxmjn.supabase.co';
const pub="sb_publishable_LSt44gaKTH8OT5kYWv_2dg_wHsNsmuN";
const secret=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
assert(secret?.startsWith('sb_secret_'),'Missing Development-only admin secret');
async function req(path,key,token,method='GET',body){
 const r=await fetch(base+path,{method,headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>null);return {status:r.status,data,ok:r.ok};
}

import {chromium} from 'playwright';
const preview=process.env.DBD_PREVIEW_URL;
assert(preview&&/^https:\/\/chatgpt-next-25-[a-z0-9]+-ct-next-25\.vercel\.app$/.test(preview),'Expected a pinned Development Vercel preview URL');
const bypass=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
assert(bypass,'Missing preview bypass');
const users=[];
const preflightFailures=[];
const browser=await chromium.launch();
try{
 for(const [name,signal] of [['Elena Mitchell','Independence'],['Robert Hayes','Teaching']]){
  const email='dbd-'+randomUUID()+'@example.com',password=randomUUID()+'Aa1!';
  const created=await req('/auth/v1/admin/users',secret,null,'POST',{email,password,email_confirm:true,user_metadata:{full_name:name}});
  assert(created.ok&&created.data?.id,'Synthetic account creation failed: '+created.status);
  users.push({id:created.data.id,email,password,name,signal});
 }
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  for(const u of users){
   const context=await browser.newContext({viewport});
   try{
    await context.route('**/*',async route=>{
     const request=route.request(),url=new URL(request.url());
     if(url.origin===preview){await route.continue({headers:{...request.headers(),'x-vercel-protection-bypass':bypass}});}
     else if(url.origin===base||['GET','HEAD','OPTIONS'].includes(request.method()))await route.continue();
     else await route.abort();
    });
    const page=await context.newPage();
    async function signIn(){
     await page.goto(preview+'/auth/sign-in');
     await page.locator('form.signin-form').filter({has:page.getByRole('button',{name:'Sign in securely'})}).getByLabel('Email address',{exact:true}).fill(u.email);
     await page.locator('form.signin-form').filter({has:page.getByRole('button',{name:'Sign in securely'})}).getByLabel('Password',{exact:true}).fill(u.password);
     await page.getByRole('button',{name:'Sign in securely'}).click();
     await page.waitForURL(preview+'/dashboard',{timeout:30000});
     await page.getByRole('heading',{name:'Your personal Think Tank'}).waitFor();
    }
    await page.goto(preview+'/dashboard');
    await page.waitForURL(preview+'/auth/sign-in');
    const anonymous=await page.evaluate(async()=>{const r=await fetch('/api/checkout/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tier:'DISCOVERY'})});return r.status;});
    assert.equal(anonymous,401,'Anonymous checkout was not denied');
    const anonRound=await page.evaluate(async()=>{const r=await fetch('/api/discovery/rounds/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({round:1,requestKey:crypto.randomUUID(),goal:'continue',feedback:'Fictional test'})});return r.status;});
    assert.equal(anonRound,401,'Anonymous round completion not denied');
    await signIn();
    const paidBanner=page.getByText(/^(FOUNDING CLIENT ACCESS|DISCOVERY ACCESS|DISCOVERY \+ OPPORTUNITY INTELLIGENCE ACCESS)$/);
    assert.equal(await paidBanner.count(),0,'Unpaid account shows paid access');
    const delivery=await page.evaluate(async()=>{const r=await fetch('/api/blueprint-delivery',{cache:'no-store'});return {status:r.status,body:await r.json()};});
    assert(delivery.status===200&&delivery.body.status==='ACCESS_REQUIRED'&&delivery.body.downloadAvailable===false,'Unpaid account has incorrect delivery status');
    const rejectedUpgrade=await page.evaluate(async()=>{const r=await fetch('/api/checkout/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tier:'OPPORTUNITY_INTELLIGENCE_UPGRADE'})});return r.status;});
    assert.equal(rejectedUpgrade,403,'Unpaid account can start upgrade checkout');
    const deniedRound=await page.evaluate(async()=>{const r=await fetch('/api/discovery/rounds/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({round:1,requestKey:crypto.randomUUID(),goal:'continue',feedback:'Fictional test'})});return {status:r.status,code:(await r.json()).code};});
    assert(deniedRound.status===403&&deniedRound.code==='ACCESS_REQUIRED','Unpaid round completion was not denied');
    await page.goto(preview+'/dashboard?checkout=returned');
    await page.getByRole('heading',{name:'Your personal Think Tank'}).waitFor();
    assert.equal(await paidBanner.count(),0,'Checkout return alone granted access');
    // Wait for completed hydration, not merely visible markup. Require the exact
    // UI-driven payload to be acknowledged, and read it back without a fixture.
    page.on('response',r=>{if(new URL(r.url()).origin===preview&&new URL(r.url()).pathname==='/api/discovery')console.log('Discovery '+r.request().method()+' '+r.status());});
    page.on('pageerror',e=>console.log('Browser runtime failure: '+e.name));
    await page.goto(preview+'/start');
    const status=page.locator('.save-resume');
    await status.getByText(/Ready to save|Saved securely/).waitFor({timeout:30000});
    async function storedRecord(){
     return page.evaluate(async()=>{const r=await fetch('/api/discovery',{cache:'no-store'});return {status:r.status,body:await r.json()};});
    }
    async function toggleSignal(expected){
     const pending=page.waitForResponse(r=>{
      if(new URL(r.url()).origin!==preview||new URL(r.url()).pathname!=='/api/discovery'||r.request().method()!=='PUT')return false;
      try{return Boolean(r.request().postDataJSON().wantMore.includes(u.signal))===expected;}catch{return false;}
     },{timeout:30000});
     await page.getByRole('button',{name:u.signal,exact:true}).click();
     const response=await pending;
     assert(response.ok(),'Interactive Discovery save returned HTTP '+response.status());
     assert((await response.json()).saved===true,'Interactive save was not acknowledged');
     await status.getByText('Saved securely',{exact:true}).waitFor();
     const stored=await storedRecord();
     assert(stored.status===200,'Readback failed: '+stored.status);
     assert(Boolean(stored.body.record?.record?.wantMore?.includes(u.signal))===expected,'Interactive response not persisted');
     return stored.body.record.record;
    }
    if(viewport.width===1440){
     await page.getByRole('button',{name:'I’d like to explore a business.'}).click();
     await page.getByRole('button',{name:/Give you my first clue/}).click();
     await toggleSignal(true);
    }else{
     const existing=await storedRecord();
     assert(existing.status===200&&existing.body.record?.record?.wantMore?.includes(u.signal),'Desktop answer not restored on mobile');
     await toggleSignal(false);
     await toggleSignal(true);
    }
    await page.reload();
    await status.getByText('Saved securely',{exact:true}).waitFor();
    const restored=(await storedRecord()).body.record.record;
    assert(restored.progress?.stage===2&&restored.wantMore.includes(u.signal),'Stage or answer lost on reload');
    const other=users.find(x=>x.id!==u.id);
    assert(!restored.wantMore.includes(other.signal),'Other customer signal visible');
    await page.goto(preview+'/dashboard');
    await page.getByRole('heading',{name:u.signal,exact:true}).waitFor();
    assert(!(await page.getByRole('heading',{name:other.signal,exact:true}).count()),'Other customer signal visible in dashboard');
    console.log(u.name+' '+viewport.width+': real UI save, readback, reload and isolation passed');
    for(const path of ['/dashboard/field','/dashboard/briefs','/blueprint','/start']){
     const response=await page.goto(preview+path);
     assert(response&&response.status()<400&&new URL(page.url()).origin===preview,'Customer navigation failed: '+path);
     assert(!page.url().includes('/auth/sign-in'),'Session lost: '+path);
    }
    await page.goto(preview+'/dashboard');
    await page.getByRole('button',{name:'Sign out',exact:true}).click();
    await page.waitForURL(preview+'/auth/sign-in');
    await page.goto(preview+'/dashboard');
    await page.waitForURL(preview+'/auth/sign-in');
    await signIn();
    await page.getByRole('heading',{name:u.signal,exact:true}).waitFor();
    console.log(u.name+' '+viewport.width+': browser sign-in, dashboard, UI save, navigation, sign-out and restoration passed');
    if(viewport.width===390){
     // Complete the initial round through every section on a signed-in mobile browser.
     await page.goto(preview+'/start');
     await status.getByText('Saved securely',{exact:true}).waitFor();
     await page.getByRole('button',{name:'Continue →',exact:true}).click();
     await page.getByRole('button',{name:'Fixed schedules',exact:true}).click();
     await page.getByRole('button',{name:/Put these clues to work/}).click();
     const idea=page.locator('#current-discovery-idea');
     await idea.waitFor();
     const first=await idea.innerText();
     await page.getByRole('button',{name:/Continue to the next idea/}).click();
     await page.waitForFunction(first=>document.querySelector('#current-discovery-idea')?.textContent?.trim()!==first.trim(),first);
     const second=await idea.innerText();
     assert.notEqual(second,first,'Next idea did not change');
     await status.getByText('Saved securely',{exact:true}).waitFor();
     await page.reload();
     await idea.waitFor();
     assert.equal(await idea.innerText(),second,'Current idea changed after signed-in reload');
     await page.getByRole('button',{name:/Previous idea/}).click();
     assert.equal(await idea.innerText(),first,'Previous idea did not restore the previous direction');
     await page.getByRole('button',{name:/Continue to my Discovery findings/}).click();
     for(let i=0;i<4;i++){
      const question=page.locator('.quick-layer h1');
      await question.waitFor();
      const previous=await question.innerText();
      await page.locator('.quick-answers button').first().click();
      if(i<3)await page.waitForFunction(previous=>document.querySelector('.quick-layer h1')?.textContent?.trim()!==previous.trim()&&!!document.querySelector('.quick-layer h1'),previous);
     }
     await page.locator('#discovery-signals').waitFor();
     for(const id of ['discovery-guide','discovery-signals','discovery-profile','discovery-raw-material','discovery-map','discovery-field','discovery-next']){
      assert.equal(await page.locator('#'+id).count(),1,'Discovery section missing: '+id);
     }
     const profile=page.locator('details#discovery-profile');
     await profile.locator(':scope > summary').click();
     const edit=profile.locator('details.discovery-optional-guide').first();
     await edit.locator('summary').click();
     const personal='Fictional '+u.name+' prefers '+u.signal.toLowerCase()+'.';
     await edit.locator('textarea').fill(personal);
     await page.getByRole('button',{name:/Put my raw material on the table/}).click();
     await page.locator('.knowledge-prompts textarea').first().fill('Fictional research skills of '+u.name);
     const map=page.locator('.portrait-inline-editor').first();
     await map.locator('summary').click();
     await map.locator('textarea').fill('Fictional preference: '+u.signal);
     await status.getByText('Saved securely',{exact:true}).waitFor();
     const afterEdits=(await storedRecord()).body.record.record;
     assert(JSON.stringify(afterEdits).includes(personal),'Profile edit not saved');
     assert(Object.values(afterEdits.knowledge).includes('Fictional research skills of '+u.name),'Raw material not saved');
     assert(JSON.stringify(afterEdits).includes('Fictional preference: '+u.signal),'Map edit not saved');
     const disclosure=page.locator('details.field-opportunity-list');
     await disclosure.locator(':scope > summary').click();
     const direction=(await disclosure.locator('.field-columns section:first-child article h3').first().textContent()).trim();
     const tracked=disclosure.locator('.field-columns section:first-child article').filter({has:page.getByRole('heading',{name:direction,exact:true})});
     async function chooseFieldAction(action){
      const pending=page.waitForResponse(r=>{
       if(new URL(r.url()).origin!==preview||new URL(r.url()).pathname!=='/api/discovery'||r.request().method()!=='PUT')return false;
       try{return r.request().postDataJSON().fieldActions?.[direction]===action;}catch{return false;}
      },{timeout:30000});
      await tracked.getByRole('button',{name:action}).click();
      const r=await pending;
      assert(r.ok()&&(await r.json()).saved===true,'Field action was not acknowledged: '+action+' '+r.status());
      await status.getByText('Saved securely',{exact:true}).waitFor();
      assert.equal((await storedRecord()).body.record.record.fieldActions[direction],action);
     }
     await chooseFieldAction('KEEP IN MY FIELD');
     await chooseFieldAction('THAT DOESN’T FEEL RIGHT');
     await page.goto(preview+'/dashboard/field');
     const discarded=page.locator('.discard-column .field-card').filter({has:page.getByRole('heading',{name:direction,exact:true})});
     await discarded.waitFor();
     await page.goto(preview+'/blueprint');
     await page.getByText('YOUR WORKING SUMMARY',{exact:true}).waitFor();
     assert.equal(await page.locator('[data-research-opportunity]').count(),0,'Rejected direction was retained in Blueprint');
     await page.goto(preview+'/dashboard/field');
     await discarded.locator('select').selectOption('KEEP IN VIEW');
     await page.getByText('Field saved to your Discovery Record.',{exact:true}).waitFor();
     await page.goto(preview+'/blueprint');
     await page.locator('[data-research-opportunity]').first().waitFor();
     assert.equal(await page.locator('[data-research-opportunity]').first().getAttribute('data-research-opportunity'),direction,'Restored field direction not reflected in Blueprint');
     await page.goto(preview+'/start');
     await page.locator('#discovery-next').waitFor();
     const next=page.locator('.next-lanes');
     await next.getByRole('button',{name:/I like some ideas and want to discover even more/}).click();
     await next.getByRole('button',{name:'Continue discovering →',exact:true}).click();
     await next.getByRole('alert').getByText('A verified Discovery purchase is required before opening another round.',{exact:true}).waitFor();
     assert.equal((await storedRecord()).body.record.record.round,1,'Unpaid customer advanced the active round');
     console.log(u.name+': seven Discovery destinations, personalized edits, idea restoration, rejected and restored Field/Blueprint state and unpaid round lock passed');
    }
    if(viewport.width===1440){
     // With fulfillment deliberately disabled, verify correct test price
     // configuration before refusing to create a payable session.
     const tier=u.signal==='Independence'?'DISCOVERY':'OPPORTUNITY_INTELLIGENCE';
     const checkout=await page.evaluate(async tier=>{const r=await fetch('/api/checkout/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tier})});return {status:r.status,code:(await r.json()).code};},tier);
     console.log(tier+' checkout preflight: HTTP '+checkout.status+' code='+checkout.code);
     if(checkout.status!==503||checkout.code!=='FULFILLMENT_NOT_READY')preflightFailures.push(tier+' '+checkout.status+' '+checkout.code);
    }
   }finally{await context.close();}
  }
 }
 assert.equal(preflightFailures.length,0,'Checkout preflight failures: '+preflightFailures.join('; '));
}finally{
 await browser.close();
 const cleanup=await Promise.all(users.map(u=>req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE')));
 assert(cleanup.every(r=>r.ok),'Synthetic cleanup failed');
}
