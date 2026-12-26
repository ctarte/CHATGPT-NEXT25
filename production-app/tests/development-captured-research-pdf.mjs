import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {PDFDocument,PDFName} from 'pdf-lib';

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
async function makeUser(name,role,tier,live=false){
 const email='dbd-'+randomUUID()+'@example.com',password=randomUUID()+'Aa1!';
 const created=await req('/auth/v1/admin/users',secret,null,'POST',{email,password,email_confirm:true,
  user_metadata:{full_name:name,dbd_blueprint_role:'admin',dbd_payment_role:'admin'},app_metadata:{...(role?{dbd_blueprint_role:role}:{}),...(role==='admin'?{dbd_payment_role:'admin'}:{}),...(live?{dbd_live_research_test:'2026-12-22-dedicated-brave-key-retry'}:tier?{dbd_test_fixture:true}:{})}});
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

const title='Specialty Research & Insight Practice',marker='Fictional Robert research evidence',caseKey='2026-12-22-dedicated-brave-key-retry';
try{
 const past=await req('/rest/v1/dbd_live_research_qa_runs?case_key=eq.'+caseKey+'&select=status,calls',secret,null);
 assert(past.ok&&past.data[0]?.status==='COMPLETED'&&past.data[0]?.calls===22,'The prior live QA case must have completed');
 const u=await makeUser('Fictional Robert Hayes',null,'OPPORTUNITY_INTELLIGENCE',false);
 const other=await makeUser('Fictional Unpaid',null,null);
 const reviewer=await makeUser('Fictional Reviewer','reviewer',null);
 const admin=await makeUser('Fictional Release Operator','admin',null);
 const page=await signIn(u,true),po=await signIn(other),pr=await signIn(reviewer),pa=await signIn(admin);
 const idea='fixture-'+randomUUID();
 const record={version:2,startingPoint:'Fictional live research acceptance',wantMore:[marker,'Independence'],wantLess:['Fixed schedules'],
 round:1,seen:[idea],reactions:{[idea]:'CURIOUS'},rejectionReasons:{},quickAnswers:{1:'A',2:'B',3:'C',4:'D'},
 knowledge:{background:'Fictional research professional interested in an independent consulting practice'},fieldActions:{[title]:'KEEP IN VIEW'},lane:'SURPRISE ME',
 briefsOpened:[title],experiments:[{possibility:title,test:'Interview three potential fictional clients',learning:['Understand customer needs'],time:'14 days',status:'PLANNED'}],
 progress:{stage:5,index:0,round:1,quickQuestion:4,ideaIds:[idea]}};
 assert.equal((await api(page,'/api/discovery','PUT',record)).status,200,'Fictional journal could not be saved');
 const completed=await api(page,'/api/discovery/rounds/complete','POST',{round:1,requestKey:randomUUID(),goal:'finish',feedback:''});
 assert.equal(completed.body?.status,'FINISHED','Fictional Discovery ledger not complete');
 assert.equal((await api(po,'/api/opportunity-intelligence','POST',{opportunity:title,path:'BUSINESS'})).status,403,'Unpaid customer had access to research');
 assert.equal((await api(page,'/api/opportunity-intelligence','POST',{opportunity:title,path:'CAREER'})).status,400,'Incorrect pathway accepted');
 const token=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email:u.email,password:u.password});
 assert(token.ok);
 assert(!(await req('/rest/v1/dbd_live_research_qa_runs?select=case_key',pub,token.data.access_token)).ok,'Customer could view singleton budget');
 // Replay the exact completed December 22 live research as a Development fixture.
 // Verify its checksum before seeding; do not make any additional Brave requests.
 const captured=JSON.parse(readFileSync('captured-brave/verified-research.json','utf8'));
 assert.equal(captured.provider,'BRAVE');
 assert.equal(captured.result.readiness.commitment,'EXPLORE');
 assert.equal(createHash('sha256').update(canonical(captured.result)).digest('hex'),captured.result_checksum,'Captured evidence checksum mismatch');
 const seed=await req('/rest/v1/dbd_opportunity_research_results',secret,null,'POST',{user_id:u.id,opportunity:title,path:'BUSINESS',provider:'DEVELOPMENT_FIXTURE',result:captured.result,result_checksum:captured.result_checksum});
 assert(seed.ok,'Captured-data fixture replay failed');
 const refreshed=await api(page,'/api/discovery');assert.equal(refreshed.status,200);
 const source=captured.result.dossier.items.flatMap(i=>i.sources||[])[0];assert(source?.url&&JSON.stringify(refreshed.body).includes(source.url),'Captured live evidence missing from saved journal');
 const budget=await req('/rest/v1/dbd_live_research_qa_runs?case_key=eq.'+caseKey+'&select=status,calls',secret,null);
 assert.equal(budget.data[0].calls,22);console.log('PASS: replaying exact checksum-verified real candidates as a Development-only fixture. No additional Brave calls.');
 mkdirSync('live-research-qa',{recursive:true});
 const request=await api(page,'/api/blueprint-delivery','POST',{requestReview:true});
 assert.equal(request.status,201,'Live-source PDF generation failed: '+JSON.stringify(request.body));
 const id=request.body.id;assert(id);
 const queue=await api(pr,'/api/internal/studio/queue');assert.equal(queue.status,200);
 const report=queue.body.reports.find(x=>x.id===id);assert(report&&report.status==='PENDING_REVIEW');
 const review=await api(pr,'/api/internal/reports/'+id+'/render');assert.equal(review.status,200);
 const bytes=Buffer.from(review.body);assert.equal(createHash('sha256').update(bytes).digest('hex'),report.checksum);
 const extracted=execFileSync('pdftotext',['-','-'],{input:bytes,encoding:'utf8'});
 const pdf=await PDFDocument.load(bytes);assert(pdf.getPageCount()>0&&extracted.includes(marker),'Personalized evidence missing in live PDF');
 assert(extracted.includes('Specialty Research'),'Opportunity missing from PDF');
 assert(extracted.includes('additional retrieved candidates')&&/(bls|census|sba)\.gov/.test(extracted),'Selected source citations or retained-candidate disclosure missing');
 assert(extracted.includes('Verify next:')&&extracted.includes('Your saved proposed test:')&&extracted.includes('Interview three potential fictional clients'),'Specific decision and verification actions missing from PDF');
 assert(!extracted.includes('&#x27;'),'HTML entity displayed literally in PDF');
 const action=extracted.indexOf('Your next 90 days'),appendix=extracted.indexOf('Research evidence and sources'),citation=extracted.indexOf('Source (');
 assert(action>=0&&appendix>action&&citation>appendix,'Evidence appendix does not follow the customer action plan');
 assert(/Evidence at a glance:\s*0 of 8/.test(extracted),'Evidence strength overstated for the captured unresolved case');
 assert(extracted.includes('Search date signal (not verified)')&&extracted.includes('Days 1–30 | Learn')&&extracted.includes('Days 61–90 | Decide'),'Date caveat or actionable milestones missing');
 const planPage=extracted.split('\f').find(p=>p.includes('Your next 90 days'));
 assert(planPage?.includes('Days 1–30 | Learn')&&planPage.includes('Days 31–60 | Verify')&&planPage.includes('Days 61–90 | Decide'),'The three-phase fixture plan should fit one page');
 const expectedURLs=new Set(captured.result.dossier.items.flatMap(i=>(i.sources||[]).map(s=>new URL(s.url).href)));
 const links=pdf.getPages().flatMap(p=>(p.node.Annots()?.asArray()||[]).map(ref=>pdf.context.lookup(ref)).map(a=>a.lookup(PDFName.of('A')).lookup(PDFName.of('URI')).decodeText()));
 assert(links.length>=8&&links.every(v=>expectedURLs.has(v)),'Source hyperlinks must reference only exact retained evidence URLs');
 console.log('PASS: 90-day plan on one page; '+new Set(links).size+' distinct clickable evidence source URLs.');
 writeFileSync('live-research-qa/fictional-blueprint.pdf',bytes);
 const approval='/api/internal/qa/'+id,release='/api/internal/ops/blueprints/'+id+'/release',download='/api/blueprints/'+id+'/download';
 assert.equal((await api(page,download)).status,404);
 assert.equal((await api(pa,release,'POST',{release:true,checksum:report.checksum})).status,409);
 const qualityChecks={document:true,personalization:true,limitations:true,sources:true};
 const notes='Automated fictional QA exercises review attestation and delivery; not a commercial source-verification approval.';
 assert.equal((await api(pr,approval,'POST',{approve:true,checksum:report.checksum,notes})).status,400,'Reviewer could bypass checklist');
 assert.equal((await api(pr,approval,'POST',{approve:true,checksum:report.checksum,notes,qualityChecks:{...qualityChecks,sources:false}})).status,400,'Premium reviewer could omit source check');
 assert.equal((await api(pr,approval,'POST',{approve:true,checksum:report.checksum,notes,qualityChecks})).status,200);
 assert.equal((await api(page,download)).status,404);
 assert.equal((await api(pa,release,'POST',{release:true,checksum:report.checksum})).body?.status,'RELEASED');
 const delivered=await api(page,download);assert.equal(delivered.status,200);assert.match(delivered.cache,/private.*no-store/);
 assert.equal(createHash('sha256').update(Buffer.from(delivered.body)).digest('hex'),report.checksum);
 assert.equal((await api(po,download)).status,404);
 await page.goto(preview+'/blueprint',{waitUntil:'domcontentloaded'});await page.getByRole('link',{name:'Download my approved Blueprint (PDF) →'}).waitFor({timeout:30000});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+3),'Mobile Blueprint horizontal overflow');
 const finalBudget=await req('/rest/v1/dbd_live_research_qa_runs?case_key=eq.'+caseKey+'&select=status,calls',secret,null);assert.equal(finalBudget.data[0].calls,22,'Additional provider requests unexpectedly consumed');
 console.log('PASS: captured live-source fictional Blueprint, '+pdf.getPageCount()+' PDF pages, checksum, reviewer approval, administrator release, owner-only private download, mobile link.');
}finally{
 await Promise.all(contexts.map(c=>c.close()));await browser.close();
 const cleanup=await Promise.all(users.map(u=>req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE')));
 assert(cleanup.every(r=>r.ok),'Fictional QA account cleanup failed');console.log('Fictional QA accounts cleaned; durable one-shot budget retained.');
}
