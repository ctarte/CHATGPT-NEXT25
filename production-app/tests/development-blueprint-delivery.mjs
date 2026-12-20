import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {PDFDocument} from 'pdf-lib';

const base='https://gkscvibcubqkzehvxmjn.supabase.co';
const pub='sb_publishable_LSt44gaKTH8OT5kYWv_2dg_wHsNsmuN';
const secret=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
const preview=process.env.DBD_PREVIEW_URL;
const bypass=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
assert(secret?.startsWith('sb_secret_')&&bypass,'Missing isolated Development credentials');
assert(/^https:\/\/chatgpt-next-25-[a-z0-9]+-ct-next-25\.vercel\.app$/.test(preview||''),'Expected pinned Development deployment');
const users=[],contexts=[];
const browser=await chromium.launch();
async function req(path,key,token,method='GET',body){
 const r=await fetch(base+path,{method,headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,ok:r.ok,data:await r.json().catch(()=>null)};
}
async function makeUser(name,role,tier){
 const email='dbd-'+randomUUID()+'@example.com',password=randomUUID()+'Aa1!';
 const created=await req('/auth/v1/admin/users',secret,null,'POST',{email,password,email_confirm:true,
  user_metadata:{full_name:name,dbd_blueprint_role:'admin'},...(role?{app_metadata:{dbd_blueprint_role:role}}:{})});
 assert(created.ok&&created.data?.id,'Synthetic account creation failed: '+created.status);
 const u={id:created.data.id,email,password,name,tier};users.push(u);
 // Fixture only: this workflow tests delivery, not Stripe. Actual sandbox
 // payment and webhook fulfillment are tested separately in checkout acceptance.
 if(tier){
  const fixture=await req('/rest/v1/purchase_entitlements',secret,null,'POST',{user_id:u.id,
   stripe_session_id:'cs_test_fixture_'+randomUUID(),stripe_event_id:'evt_fixture_'+randomUUID(),
   price_id:'price_fixture_only',payment_status:'paid',entitlement:tier});
  assert(fixture.ok,'Synthetic entitlement fixture failed: '+fixture.status);
 }
 return u;
}
async function signIn(u,mobile=false){
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},acceptDownloads:true});contexts.push(context);
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin===preview)await route.continue({headers:{...request.headers(),'x-vercel-protection-bypass':bypass}});
  else if(url.origin===base||['GET','HEAD','OPTIONS'].includes(request.method()))await route.continue();
  else await route.abort();
 });
 const page=await context.newPage();await page.goto(preview+'/auth/sign-in');
 const form=page.locator('form.signin-form').filter({has:page.getByRole('button',{name:'Sign in securely'})});
 await form.getByLabel('Email address',{exact:true}).fill(u.email);await form.getByLabel('Password',{exact:true}).fill(u.password);
 await page.getByRole('button',{name:'Sign in securely'}).click();await page.waitForURL(preview+'/dashboard',{timeout:30000});
 return page;
}
async function api(page,path,method='GET',body){
 return page.evaluate(async({path,method,body})=>{
  const r=await fetch(path,{method,cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const ct=r.headers.get('content-type')||'';
  return {status:r.status,cache:r.headers.get('cache-control'),disposition:r.headers.get('content-disposition'),
   body:ct.includes('application/pdf')?Array.from(new Uint8Array(await r.arrayBuffer())):await r.json().catch(()=>null)};
 },{path,method,body});
}
const testMarkerA='Fictional Elena workshop evidence',testMarkerB='Fictional Robert research evidence';
async function prepare(u,page,marker){
 const title=marker+' direction',idea='fixture-'+randomUUID();
 const record={version:2,startingPoint:'Fictional Discovery delivery test',wantMore:[marker,'Independence'],wantLess:['Fixed schedules'],
 round:1,seen:[idea],reactions:{[idea]:'CURIOUS'},rejectionReasons:{},quickAnswers:{1:'A',2:'B',3:'C',4:'D'},
 knowledge:{background:'Fictional professional experience for '+marker},fieldActions:{[title]:'KEEP IN VIEW'},lane:'SURPRISE ME',
 briefsOpened:[title],experiments:[{possibility:title,test:'Run a small fictional interview pilot',learning:['Understand customer needs'],time:'14 days',status:'PLANNED'}],
 progress:{stage:5,index:0,round:1,quickQuestion:4,ideaIds:[idea]}};
 if(u.tier==='OPPORTUNITY_INTELLIGENCE'){
  record.evidenceDossiers={[title]:{opportunity:title,path:'BUSINESS',hypothesis:'Synthetic fixture only',items:[{lens:'MARKET',status:'UNRESOLVED',finding:'Fictional test finding; not real research.',sources:[{label:'Fictional source fixture',url:'https://example.com/fictional',checkedAt:'2026-12-20'}]}]}};
  record.decisionBriefs={[title]:{title,status:'KEEP RESEARCHING',nextStep:'Validate this fictional research example',encouraging:['Fictional interest'],needsProof:['Market demand unverified'],changeOurMind:['No actual demand evidence']}};
 }
 const before=await api(page,'/api/blueprint-delivery','POST',{requestReview:true});assert.equal(before.status,409,'Report could be requested without a completed ledger');
 const saved=await api(page,'/api/discovery','PUT',record);assert.equal(saved.status,200,'Fixture Discovery save failed: '+JSON.stringify(saved.body));
 const completed=await api(page,'/api/discovery/rounds/complete','POST',{round:1,requestKey:randomUUID(),goal:'finish',feedback:''});
 assert.equal(completed.body?.status,'FINISHED','Could not complete fictional Discovery ledger: '+JSON.stringify(completed.body));
 const status=await api(page,'/api/blueprint-delivery');assert(status.status===200&&status.body.requestAvailable&&!status.body.downloadAvailable,'Readiness and unreleased status wrong: '+JSON.stringify(status.body));
 const request=await api(page,'/api/blueprint-delivery','POST',{requestReview:true});
 assert.equal(request.status,201,'Report generation failed: '+JSON.stringify(request.body));assert.equal(request.body.status,'PENDING_REVIEW');
 const id=request.body.id;assert(id);
 const repeat=await api(page,'/api/blueprint-delivery','POST',{requestReview:true});assert.equal(repeat.body?.id,id,'Duplicate report was created');
 assert.equal((await api(page,'/api/blueprints/'+id+'/download')).status,404,'Private draft exposed to customer');
 assert.equal((await api(page,'/api/internal/studio/queue')).status,403,'Customer spoofed staff role with user metadata');
 assert.equal((await api(page,'/api/internal/qa/'+id,'POST',{approve:true,checksum:'a'.repeat(64),notes:'Fictional impersonation'})).status,403,'Customer could approve report');
 console.log('PASS '+u.tier+': completed ledger, generated one immutable draft, duplicate request idempotent, customer draft and staff access denied');
 return id;
}
function verifyPDF(response,marker,otherMarker,expectedChecksum){
 assert.equal(response.status,200,'PDF endpoint unavailable');
 assert.match(response.cache,/private.*no-store/);assert.match(response.disposition,/attachment/);
 const bytes=Buffer.from(response.body);assert.match(bytes.subarray(0,5).toString(),/%PDF-/);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),expectedChecksum,'PDF checksum mismatch');
 const extracted=execFileSync('pdftotext',['-','-'],{input:bytes,encoding:'utf8'});
 assert(extracted.includes(marker),'Personalized customer evidence missing in PDF');
 assert(!extracted.includes(otherMarker),'Another customer\\x27s evidence appeared in PDF');
 return {bytes,extracted};
}
try{
 const a=await makeUser('Fictional Elena Mitchell',null,'DISCOVERY');
 const b=await makeUser('Fictional Robert Hayes',null,'OPPORTUNITY_INTELLIGENCE');
 const reviewer=await makeUser('Fictional Reviewer','reviewer',null);
 const administrator=await makeUser('Fictional Release Operator','admin',null);
 const unpaid=await makeUser('Fictional Unpaid',null,null);
 const pa=await signIn(a),pb=await signIn(b,true),pr=await signIn(reviewer),po=await signIn(administrator),pu=await signIn(unpaid);
 const denied=await api(pu,'/api/blueprint-delivery','POST',{requestReview:true});assert.equal(denied.status,403,'Unpaid customer requested final review');
 const ia=await prepare(a,pa,testMarkerA),ib=await prepare(b,pb,testMarkerB);
 const token=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email:a.email,password:a.password});
 assert(token.ok);const direct=await req('/rest/v1/discovery_blueprint_deliveries?select=pdf_base64',pub,token.data.access_token);
 assert(!direct.ok,'Customer can read the private PDF store directly');
 const queue=await api(pr,'/api/internal/studio/queue');assert.equal(queue.status,200);
 for(const [id,customer,other,marker,otherMarker,tier] of [[ia,pa,pb,testMarkerA,testMarkerB,'DISCOVERY'],[ib,pb,pa,testMarkerB,testMarkerA,'OPPORTUNITY_INTELLIGENCE']]){
  const row=queue.body.reports.find(x=>x.id===id);assert(row&&row.status==='PENDING_REVIEW');
  const review=await api(pr,'/api/internal/reports/'+id+'/render');
  const result=verifyPDF(review,marker,otherMarker,row.checksum);
  const parsed=await PDFDocument.load(result.bytes);assert(parsed.getPageCount()>0);
  if(tier==='OPPORTUNITY_INTELLIGENCE')assert(result.extracted.includes('Fictional source fixture'),'Premium evidence source missing');
  const releasePath='/api/internal/ops/blueprints/'+id+'/release',approvePath='/api/internal/qa/'+id,downloadPath='/api/blueprints/'+id+'/download';
  assert.equal((await api(po,releasePath,'POST',{release:true,checksum:row.checksum})).status,409,'Release without QA allowed');
  assert.equal((await api(pr,approvePath,'POST',{approve:true,checksum:'a'.repeat(64),notes:'Wrong fixture checksum'})).status,409,'Mismatched checksum approved');
  const approved=await api(pr,approvePath,'POST',{approve:true,checksum:row.checksum,notes:'Fictional test document reviewed; verify content and privacy.'});
  assert.equal(approved.status,200,'Reviewer approval failed: '+JSON.stringify(approved.body));
  assert.equal((await api(customer,downloadPath)).status,404,'Approval alone released PDF');
  assert.equal((await api(pr,releasePath,'POST',{release:true,checksum:row.checksum})).status,403,'Reviewer could perform admin release');
  const released=await api(po,releasePath,'POST',{release:true,checksum:row.checksum});assert.equal(released.body?.status,'RELEASED','Admin release failed: '+JSON.stringify(released.body));
  const delivered=await api(customer,downloadPath);verifyPDF(delivered,marker,otherMarker,row.checksum);
  assert.equal((await api(other,downloadPath)).status,404,'Released PDF exposed cross-customer');
  assert.equal((await api(pu,downloadPath)).status,404,'Released PDF exposed to unpaid account');
  const state=await api(customer,'/api/blueprint-delivery');assert(state.body.downloadAvailable&&state.body.downloadUrl===downloadPath,'Delivery status did not expose only own released PDF');
  await customer.goto(preview+'/blueprint',{waitUntil:'domcontentloaded'});
  await customer.getByRole('link',{name:'Download my approved Blueprint (PDF) →'}).waitFor({timeout:30000});
  assert(await customer.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+3),'Blueprint has horizontal overflow');
  console.log('PASS '+tier+': personal PDF text and structure, checksum, private review, approval lock, administrator release, customer-only download and responsive delivery link');
 }
 // Security-policy fixture, independent of actual reversal webhook testing.
 const held=await req('/rest/v1/dbd_payment_review_holds',secret,null,'POST',{user_id:a.id,stripe_payment_intent_id:'pi_fixture'+randomUUID().replaceAll('-',''),stripe_event_id:'evt_fixture_'+randomUUID(),reason:'FULL_REFUND'});
 assert(held.ok,'Could not create fictional review-hold fixture');
 await pa.goto(preview+'/dashboard');await pa.getByRole('heading',{name:'Your purchase is under review.'}).waitFor({timeout:30000});
 assert.equal((await api(pa,'/api/discovery')).status,403);
 assert.equal((await api(pa,'/api/discovery','PUT',{})).status,403);
 assert.equal((await api(pa,'/api/blueprints/'+ia+'/download')).status,404);
 assert.equal((await api(pa,'/api/blueprint-delivery','POST',{requestReview:true})).status,403);
 const lock=await api(pa,'/api/blueprint-delivery');assert.equal(lock.body.status,'PAYMENT_REVIEW_REQUIRED');assert.equal(lock.body.downloadAvailable,false);
 const raw=await req('/rest/v1/discovery_records?select=record',pub,token.data.access_token);assert(raw.ok&&raw.data.length===0,'Held account read saved work directly');
 const rawPurchase=await req('/rest/v1/purchase_entitlements?select=entitlement',pub,token.data.access_token);assert(rawPurchase.ok&&rawPurchase.data.length===0,'Held account read paid entitlement directly');
 const ownHold=await req('/rest/v1/dbd_payment_review_holds?select=user_id',pub,token.data.access_token);assert(ownHold.ok&&ownHold.data.length===1&&ownHold.data[0].user_id===a.id,'Hold RLS failed');
 const alterHold=await req('/rest/v1/dbd_payment_review_holds?user_id=eq.'+a.id,pub,token.data.access_token,'DELETE');assert(!alterHold.ok,'Customer was able to undo payment hold');
 const preserve=await req('/rest/v1/discovery_records?select=record&user_id=eq.'+a.id,secret,null);assert(preserve.ok&&JSON.stringify(preserve.data).includes(testMarkerA),'Saved work was deleted by hold');
 const savedPDF=await req('/rest/v1/discovery_blueprint_deliveries?select=status,checksum&id=eq.'+ia,secret,null);assert(savedPDF.ok&&savedPDF.data[0].status==='RELEASED','Historical released PDF was deleted');
 assert.equal((await api(pb,'/api/blueprints/'+ib+'/download')).status,200,'Another customer affected by held account');
 console.log('PASS: review hold blocks future PDF delivery, customer direct data access and modification; saved work and released PDF retained; other customer unaffected');
 console.log('PASS: fictional Development fixtures only; no live payment or customer data used');
}finally{
 await Promise.all(contexts.map(c=>c.close()));await browser.close();
 const cleanup=await Promise.all(users.map(u=>req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE')));
 assert(cleanup.every(r=>r.ok),'Fictional account cleanup failed');console.log('Fictional Blueprint test accounts cleaned');
}
