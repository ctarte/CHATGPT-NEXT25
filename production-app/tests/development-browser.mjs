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
const preview='https://chatgpt-next-25-6ss2a05t4-ct-next-25.vercel.app';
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
    // Exercise actual Discovery controls before any API fixture is written.
    await page.goto(preview+'/start');
    const choice=page.getByRole('button',{name:'I’d like to explore a business.'});
    if(await choice.isVisible()){
      await page.waitForTimeout(700);
      await choice.click();
      await page.getByRole('button',{name:/Give you my first clue/}).click();
      const pendingSave=page.waitForResponse(r=>r.url()===preview+'/api/discovery'&&r.request().method()==='PUT'&&r.ok(),{timeout:20000}).catch(()=>null);
      await page.getByRole('button',{name:u.signal,exact:true}).click();
      const persisted=await pendingSave;
      assert(persisted,'Interactive Discovery did not produce a successful save');
      const stored=await page.evaluate(async()=>{const r=await fetch('/api/discovery');return r.json();});
      assert(stored.record?.record?.wantMore?.includes(u.signal),'Interactive response missing from saved record');
      console.log(u.name+' '+viewport.width+': interactive Discovery response saved');
    }else{
      // Existing account from earlier viewport: verify restored data rather than overwrite.
      const stored=await page.evaluate(async()=>{const r=await fetch('/api/discovery');return r.json();});
      assert(stored.record?.record?.wantMore?.includes(u.signal),'Previously saved Discovery response missing');
    }
    const record={version:2,round:1,startingPoint:'Business',wantMore:[u.signal],wantLess:[],seen:[],reactions:{},rejectionReasons:{},knowledge:{},fieldActions:{},briefsOpened:[]};
    const saved=await page.evaluate(async record=>{const r=await fetch('/api/discovery',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(record)});return {status:r.status,body:await r.json()};},record);
    assert(saved.status===200&&saved.body.saved,'Website save failed: '+saved.status);
    await page.reload();
    await page.getByRole('heading',{name:u.signal,exact:true}).waitFor();
    const other=users.find(x=>x.id!==u.id);
    assert(!(await page.getByRole('heading',{name:other.signal,exact:true}).count()),'Other customer signal visible');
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
    console.log(u.name+' '+viewport.width+': browser sign-in, dashboard, website API save, navigation, sign-out and restoration passed');
   }finally{await context.close();}
  }
 }
}finally{
 await browser.close();
 for(const u of users){const removed=await req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE');assert(removed.ok,'Synthetic cleanup failed: '+removed.status);}
}
