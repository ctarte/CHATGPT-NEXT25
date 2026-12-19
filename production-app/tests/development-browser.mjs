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
    await signIn();
    assert(!(await page.getByText('FOUNDING CLIENT ACCESS',{exact:true}).count()),'Unpaid account shows paid access');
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
   }finally{await context.close();}
  }
 }
}finally{
 await browser.close();
 const cleanup=await Promise.all(users.map(u=>req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE')));
 assert(cleanup.every(r=>r.ok),'Synthetic cleanup failed');
}
