import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {PDFDocument} from 'pdf-lib';
import {verifyEditorialPresentation} from './pdf-presentation-assertions.mjs';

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
  user_metadata:{full_name:name,dbd_blueprint_role:'admin',dbd_payment_role:'admin'},app_metadata:{...(role?{dbd_blueprint_role:role}:{}),...(role==='admin'?{dbd_payment_role:'admin'}:{}),...(tier?{dbd_test_fixture:true}:{})}});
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
function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v)??'null';if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'}
const testMarkerA='Fictional Elena workshop evidence',testMarkerB='Fictional Robert research evidence';
async function prepare(u,page,marker){
 const title=marker+' direction',idea='fixture-'+randomUUID();
 const record={version:2,startingPoint:'Fictional Discovery delivery test',wantMore:[marker,'Independence'],wantLess:['Fixed schedules'],
 round:1,seen:[idea],reactions:{[idea]:'CURIOUS'},rejectionReasons:{},quickAnswers:{1:'A',2:'B',3:'C',4:'D'},
 knowledge:{background:'Fictional professional experience for '+marker},fieldActions:{[title]:'KEEP IN VIEW'},lane:'SURPRISE ME',
 briefsOpened:[title],experiments:[{possibility:title,test:'Run a small fictional interview pilot',learning:['Understand customer needs'],time:'14 days',status:'PLANNED'}],
 progress:{stage:5,index:0,round:1,quickQuestion:4,ideaIds:[idea]}};
 if(u.tier==='OPPORTUNITY_INTELLIGENCE'){
  record.evidenceDossiers={[title]:{opportunity:title,path:'BOTH',hypothesis:'Untrusted journal evidence',items:[{lens:'MARKET',status:'UNRESOLVED',finding:'FAKE CUSTOMER RESEARCH MUST NOT ENTER PDF',sources:[{label:'FAKE CUSTOMER RESEARCH MUST NOT ENTER PDF',url:'https://example.com/fake',checkedAt:'2026-12-20'}]}]}};
  record.decisionBriefs={[title]:{title,status:'KEEP RESEARCHING',nextStep:'Validate this fictional research example',encouraging:['Fictional interest'],needsProof:['Market demand unverified'],changeOurMind:['No actual demand evidence']}};
 }
 const before=await api(page,'/api/blueprint-delivery','POST',{requestReview:true});assert.equal(before.status,409,'Report could be requested without a completed ledger');
 const saved=await api(page,'/api/discovery','PUT',record);assert.equal(saved.status,200,'Fixture Discovery save failed: '+JSON.stringify(saved.body));
 const completed=await api(page,'/api/discovery/rounds/complete','POST',{round:1,requestKey:randomUUID(),goal:'finish',feedback:''});
 assert.equal(completed.body?.status,'FINISHED','Could not complete fictional Discovery ledger: '+JSON.stringify(completed.body));
 if(u.tier==='OPPORTUNITY_INTELLIGENCE'){
  const token=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email:u.email,password:u.password});assert(token.ok);
  const rawRecord=await req('/rest/v1/discovery_records?select=record',pub,token.data.access_token);assert(rawRecord.ok&&rawRecord.data.length===1);
  const tamper=await req('/rest/v1/discovery_records?user_id=eq.'+u.id,pub,token.data.access_token,'PATCH',{record:{...rawRecord.data[0].record,evidenceDossiers:record.evidenceDossiers,decisionBriefs:record.decisionBriefs}});
  if(tamper.ok)console.log('Direct customer journal remains editable; unverified evidence must be ignored.');
  const fakeReport=await api(page,'/api/blueprint-delivery','POST',{requestReview:true});
  assert.equal(fakeReport.status,409,'Customer-editable research could qualify for premium PDF');
  const privateRead=await req('/rest/v1/dbd_opportunity_research_results?select=result',pub,token.data.access_token);assert(!privateRead.ok,'Customer could view private research store directly');
  const privateWrite=await req('/rest/v1/dbd_opportunity_research_results',pub,token.data.access_token,'POST',{user_id:u.id});assert(!privateWrite.ok,'Customer could write trusted research evidence');
  const unknown=await api(page,'/api/opportunity-intelligence','POST',{opportunity:'A direction not retained',path:'BOTH'});assert.equal(unknown.status,409,'Unretained research direction was accepted');
  const fixtureCall=await api(page,'/api/opportunity-intelligence','POST',{opportunity:title,path:'BOTH'});assert.equal(fixtureCall.status,503,'Fictional accounts must not call external research services');
  const deniedLease=await req('/rest/v1/rpc/dbd_claim_opportunity_research',pub,token.data.access_token,'POST',{p_user_id:u.id,p_request_id:randomUUID()});assert(!deniedLease.ok,'Customer could claim server-only research service');
  const leased=await Promise.all([1,2].map(()=>req('/rest/v1/rpc/dbd_claim_opportunity_research',secret,null,'POST',{p_user_id:u.id,p_request_id:randomUUID()})));
  assert(leased.every(x=>x.ok)&&leased.map(x=>x.data).sort().join(',')==='BUSY,CLAIMED','Concurrent research requests were not serialized');
  const dossier={opportunity:title,path:'BOTH',hypothesis:'Synthetic QA fixture only',items:[{lens:'MARKET',scope:'SHARED',question:'Fictional evidence question',whyItMatters:'Fictional test',status:'UNRESOLVED',finding:'Fictional test finding; not real research.',sources:[{label:'Fictional source fixture',url:'https://example.com/fictional',checkedAt:'2026-12-20',authority:'MARKET_SIGNAL',basis:'DIRECT',supports:'CONTEXT'}]}]};
  const readiness={opportunity:title,dimensions:[],commitment:'EXPLORE',headline:'Synthetic research readiness',explanation:'Fictional fixture only.',unresolved:['No actual market evidence'],researchConfidence:'INSUFFICIENT_EVIDENCE',researchLanguage:'Fictional test only.',hardConstraints:[]};
  const decisionBrief={eyebrow:'FICTIONAL QA FIXTURE',title,thesis:'Fictional test only',status:'KEEP RESEARCHING',nextStep:'Validate this fictional research example',encouraging:['Fictional interest'],needsProof:['Market demand unverified'],changeOurMind:['No actual demand evidence'],footer:'Fictional fixture only'};
  const result={dossier,readiness,decisionBrief};
  const trusted=await req('/rest/v1/dbd_opportunity_research_results',secret,null,'POST',{user_id:u.id,opportunity:title,path:'BOTH',provider:'DEVELOPMENT_FIXTURE',result,result_checksum:createHash('sha256').update(canonical(result)).digest('hex')});assert(trusted.ok,'Private server-only research fixture insertion failed: '+trusted.status);
  const refresh=await api(page,'/api/discovery');assert.equal(refresh.status,200);assert(JSON.stringify(refresh.body).includes('Fictional source fixture')&&!JSON.stringify(refresh.body).includes('FAKE CUSTOMER RESEARCH MUST NOT ENTER PDF'),'Journal overlay did not use private trusted source');
  console.log('PASS: client research spoof rejected, retained-direction gate, private evidence store, server-only concurrent research lease and trusted fixture overlay');
 }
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
 const ia=await prepare(a,pa,testMarkerA);let ib=await prepare(b,pb,testMarkerB);
 const token=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email:a.email,password:a.password});
 assert(token.ok);const direct=await req('/rest/v1/discovery_blueprint_deliveries?select=pdf_base64',pub,token.data.access_token);
 assert(!direct.ok,'Customer can read the private PDF store directly');
 const queue=await api(pr,'/api/internal/studio/queue');assert.equal(queue.status,200);
 for(let [id,customer,other,marker,otherMarker,tier] of [[ia,pa,pb,testMarkerA,testMarkerB,'DISCOVERY'],[ib,pb,pa,testMarkerB,testMarkerA,'OPPORTUNITY_INTELLIGENCE']]){
  let row=queue.body.reports.find(x=>x.id===id);assert(row&&row.status==='PENDING_REVIEW');
  const review=await api(pr,'/api/internal/reports/'+id+'/render');
  const result=verifyPDF(review,marker,otherMarker,row.checksum);
  const parsed=await PDFDocument.load(result.bytes);assert(parsed.getPageCount()>0);
  verifyEditorialPresentation(result.bytes,tier==='DISCOVERY'?'Discovery':'Discovery + Opportunity Intelligence');
  if(tier==='OPPORTUNITY_INTELLIGENCE'){assert(result.extracted.includes('Fictional source fixture'),'Premium evidence source missing');assert(!result.extracted.includes('FAKE CUSTOMER RESEARCH MUST NOT ENTER PDF'),'Untrusted customer evidence entered the PDF');}
  if(tier==='OPPORTUNITY_INTELLIGENCE'){
   const originalId=id,originalChecksum=row.checksum,path='/api/internal/reports/'+id+'/source-review';
   const qualityChecks={document:true,personalization:true,limitations:true,sources:true};
   assert.equal((await api(pr,'/api/internal/qa/'+id,'POST',{approve:true,checksum:row.checksum,notes:'Fictional draft cannot bypass source review.',qualityChecks})).status,409);
   assert.equal((await api(customer,path)).status,403);
   const options=await api(pr,path);assert.equal(options.status,200);assert.equal(options.body.sources.length,1);
   const finding={sourceIndex:0,sourceDate:'UNKNOWN',observation:'Synthetic fixture only, not a real market observation.',implication:'This fictional report tests customer-facing source review.',limitation:'No genuine market or earnings conclusion is supported.',nextAction:'Verify a real source and conduct independent customer interviews.',attested:true};
   assert.equal((await api(pr,path,'POST',{checksum:row.checksum,findings:[{...finding,sourceIndex:99}]})).status,400);
   assert.equal((await api(pr,path,'POST',{checksum:row.checksum,findings:[finding,finding]})).status,400);
   assert.equal((await api(pr,path,'POST',{checksum:'a'.repeat(64),findings:[finding]})).status,409);
   const reviewed=await Promise.all([1,2].map(()=>api(pr,path,'POST',{checksum:row.checksum,findings:[finding]})));
   assert.deepEqual(reviewed.map(r=>r.status).sort(),[201,409],JSON.stringify(reviewed.map(r=>({status:r.status,body:r.body}))));
   id=reviewed.find(r=>r.status===201).body.id;ib=id;
   const reviewedQueue=await api(pr,'/api/internal/studio/queue');
   row=reviewedQueue.body.reports.find(x=>x.id===id);assert(row&&row.supersedes_id===originalId&&row.checksum!==originalChecksum);
   assert(!reviewedQueue.body.reports.some(x=>x.id===originalId));
   const revised=verifyPDF(await api(pr,'/api/internal/reports/'+id+'/render'),marker,otherMarker,row.checksum);
   verifyEditorialPresentation(revised.bytes,'Discovery + Opportunity Intelligence');
   assert(revised.extracted.includes('Source-checked findings')&&revised.extracted.includes('No genuine market or earnings conclusion is supported.'));
   const stored=await req('/rest/v1/discovery_blueprint_deliveries?select=status,checksum&id=eq.'+originalId,secret,null);
   assert(stored.ok&&stored.data[0].status==='SUPERSEDED'&&stored.data[0].checksum===originalChecksum);
   assert.equal((await api(customer,'/api/blueprint-delivery','POST',{requestReview:true})).body.id,id);
   assert.equal((await api(customer,'/api/blueprints/'+originalId+'/download')).status,404);
   assert.equal((await api(customer,'/api/blueprint-delivery')).body.requestAvailable,false);
   console.log('PASS: staff-only source review, stale and duplicate review rejected, immutable parent and one reviewed version, customer request idempotent.');
  }
  const releasePath='/api/internal/ops/blueprints/'+id+'/release',approvePath='/api/internal/qa/'+id,downloadPath='/api/blueprints/'+id+'/download';
  assert.equal((await api(po,releasePath,'POST',{release:true,checksum:row.checksum})).status,409,'Release without QA allowed');
  assert.equal((await api(pr,approvePath,'POST',{approve:true,checksum:'a'.repeat(64),notes:'Wrong fixture checksum'})).status,409,'Mismatched checksum approved');
  const approved=await api(pr,approvePath,'POST',{approve:true,checksum:row.checksum,notes:'Fictional test document reviewed; verify content and privacy.',qualityChecks:{document:true,personalization:true,limitations:true,sources:true}});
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
 const reversal={p_user_id:a.id,p_payment_intent_id:'pi_fixture'+randomUUID().replaceAll('-',''),p_event_id:'evt_fixture_'+randomUUID(),p_object_id:'ch_fixture_'+randomUUID(),p_reason:'FULL_REFUND'};
 const held=await req('/rest/v1/rpc/dbd_record_payment_review_event',secret,null,'POST',reversal);
 assert.equal(held.data,true,'Fixture reversal event not recorded');
 const replay=await req('/rest/v1/rpc/dbd_record_payment_review_event',secret,null,'POST',reversal);assert(replay.ok&&replay.data===false,'Signed event replay was not idempotent');
 assert(held.ok,'Could not create fictional review-hold fixture');
 await pa.goto(preview+'/dashboard');await pa.getByRole('heading',{name:'Your purchase is under review.'}).waitFor({timeout:30000});
 assert.equal((await api(pa,'/api/discovery')).status,403);
 assert.equal((await api(pa,'/api/discovery','PUT',{})).status,403);
 assert.equal((await api(pa,'/api/blueprints/'+ia+'/download')).status,404);
 assert.equal((await api(pa,'/api/blueprint-delivery','POST',{requestReview:true})).status,403);
 assert.equal((await api(pa,'/api/internal/payment-review')).status,403,'Customer could view payment review queue');
 assert.equal((await api(pr,'/api/internal/payment-review')).status,403,'Blueprint-only reviewer could view payment review queue');
 await po.goto(preview+'/internal/payment-review');await po.getByRole('heading',{name:'Payment review',exact:true}).waitFor({timeout:30000});
 const pq=await api(po,'/api/internal/payment-review');assert.equal(pq.status,200,'Payment administrator queue unavailable');
 const h=pq.body.holds.find(x=>x.user_id===a.id);assert(h&&!h.mayCheckRestoration&&h.events.length===1,'Expected reviewed payment case unavailable');
 const decision={userId:a.id,heldAt:h.held_at,eventIds:h.events.map(x=>x.stripe_event_id),decision:'CONFIRM_HOLD',notes:'Fictional administrator verified that the full refund requires continued suspension.',confirm:true};
 assert.equal((await api(pr,'/api/internal/payment-review','POST',decision)).status,403,'Unauthorized reviewer made payment decision');
 assert.equal((await api(po,'/api/internal/payment-review','POST',{...decision,decision:'RESTORE_VERIFIED_DISPUTE'})).status,409,'Full refund could be restored');
 const second=await req('/rest/v1/rpc/dbd_record_payment_review_event',secret,null,'POST',{...reversal,p_event_id:'evt_fixture_'+randomUUID()});assert(second.ok&&second.data===true);
 assert.equal((await api(po,'/api/internal/payment-review','POST',decision)).status,409,'A stale case decision was accepted after a new event');
 const updated=await api(po,'/api/internal/payment-review'),uCase=updated.body.holds.find(x=>x.user_id===a.id);
 const decided=await api(po,'/api/internal/payment-review','POST',{...decision,eventIds:uCase.events.map(x=>x.stripe_event_id)});
 assert.equal(decided.body.status,'HOLD_CONFIRMED','Payment administrator failed to record reviewed hold');
 const audit=await req('/rest/v1/dbd_payment_review_decisions?user_id=eq.'+a.id+'&select=decision,notes',secret,null);
 assert(audit.ok&&audit.data.length===1&&audit.data[0].decision==='CONFIRM_HOLD','Immutable staff decision missing');
 console.log('PASS: signed reversal event replay blocked; administrator-only payment review; stale case and full-refund restoration rejected; decision audit retained.');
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
