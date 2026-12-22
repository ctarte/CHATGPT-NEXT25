import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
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
 assert(past.ok&&past.data.length===0,'Authorized case already consumed; no external request will be made');
 const u=await makeUser('Fictional Robert Hayes',null,'OPPORTUNITY_INTELLIGENCE',true);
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
 console.log('PASS: isolated fictional premium account, completed journal, unpaid and wrong-path requests denied. Starting exactly one external research request.');
 const result=await api(page,'/api/opportunity-intelligence','POST',{opportunity:title,path:'BUSINESS'});
 const budget=await req('/rest/v1/dbd_live_research_qa_runs?case_key=eq.'+caseKey+'&select=status,calls',secret,null);
 console.log('Live research HTTP status: '+result.status+'; durable allowance: '+JSON.stringify(budget.data));
 assert.equal(result.status,200,'External research failed: '+JSON.stringify(result.body));
 assert(budget.ok&&budget.data[0]?.status==='COMPLETED'&&budget.data[0].calls>0&&budget.data[0].calls<=27,'Retry QA call budget incorrect');
 const first=await req('/rest/v1/dbd_live_research_qa_runs?case_key=eq.2026-12-22-dedicated-brave-key-one-shot&select=status,calls',secret,null);
 assert(first.ok&&first.data[0]?.status==='FAILED'&&first.data[0].calls===1&&first.data[0].calls+budget.data[0].calls<=28,'Prior attempt changed or combined budget exceeded');
 const pkg=result.body?.package;assert(pkg?.dossier?.items?.length>=7&&pkg.decisionBrief&&pkg.readiness);
 const rows=await req('/rest/v1/dbd_opportunity_research_results?user_id=eq.'+u.id+'&select=provider,result,result_checksum',secret,null);
 assert(rows.ok&&rows.data.length===1&&rows.data[0].provider==='BRAVE','Genuine provider result missing in private immutable store');
 const row=rows.data[0];assert.equal(createHash('sha256').update(canonical(row.result)).digest('hex'),row.result_checksum);
 const sources=pkg.dossier.items.flatMap(i=>i.sources||[]);
 assert(sources.length>0&&sources.every(s=>/^https?:\/\//.test(s.url)),'No valid real source URLs retrieved');
 const summary={calls:budget.data[0].calls,sourceCount:sources.length,distinctPublishers:new Set(sources.map(s=>s.publisher||new URL(s.url).hostname)).size,researchComplete:pkg.researchComplete,decision:pkg.decisionBrief.status,lenses:pkg.dossier.items.map(i=>({lens:i.lens,status:i.status,sourceCount:i.sources?.length||0,finding:i.finding,sources:(i.sources||[]).slice(0,2).map(s=>({label:s.label,url:s.url,publisher:s.publisher,publishedAt:s.publishedAt,authority:s.authority,supports:s.supports}))}))};
 console.log('LIVE_RESEARCH_SUMMARY '+JSON.stringify(summary));
 mkdirSync('live-research-qa',{recursive:true});
 writeFileSync('live-research-qa/research-summary.json',JSON.stringify(summary,null,2));
 writeFileSync('live-research-qa/verified-research.json',JSON.stringify(row,null,2));
 const refreshed=await api(page,'/api/discovery');
 assert.equal(refreshed.status,200);assert(JSON.stringify(refreshed.body).includes(sources[0].url),'Saved evidence was not overlaid on current journal');
 const repeat=await api(page,'/api/opportunity-intelligence','POST',{opportunity:title,path:'BUSINESS'});
 assert.equal(repeat.body?.code,'QA_ALREADY_CLAIMED','One-shot research could be repeated');
 const budgetAfter=await req('/rest/v1/dbd_live_research_qa_runs?case_key=eq.'+caseKey+'&select=calls',secret,null);
 assert.equal(budgetAfter.data[0].calls,budget.data[0].calls,'Repeat consumed research calls');
 console.log('PASS: real Brave evidence, verified checksum, private persistence, journal overlay and durable repeat denial.');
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
 assert(extracted.includes('Interview three potential fictional')&&/Source \((?:context only|candidate signal|candidate caution)\)/i.test(extracted),'PDF lost personalized next action or live evidence citations');
 writeFileSync('live-research-qa/fictional-blueprint.pdf',bytes);
 const approval='/api/internal/qa/'+id,release='/api/internal/ops/blueprints/'+id+'/release',download='/api/blueprints/'+id+'/download';
 assert.equal((await api(page,download)).status,404);
 assert.equal((await api(pa,release,'POST',{release:true,checksum:report.checksum})).status,409);
 assert.equal((await api(pr,approval,'POST',{approve:true,checksum:report.checksum,notes:'Automated fictional QA of real source PDF; not a commercial customer approval.'})).status,200);
 assert.equal((await api(page,download)).status,404);
 assert.equal((await api(pa,release,'POST',{release:true,checksum:report.checksum})).body?.status,'RELEASED');
 const delivered=await api(page,download);assert.equal(delivered.status,200);assert.match(delivered.cache,/private.*no-store/);
 assert.equal(createHash('sha256').update(Buffer.from(delivered.body)).digest('hex'),report.checksum);
 assert.equal((await api(po,download)).status,404);
 await page.goto(preview+'/blueprint',{waitUntil:'domcontentloaded'});await page.getByRole('link',{name:'Download my approved Blueprint (PDF) →'}).waitFor({timeout:30000});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+3),'Mobile Blueprint horizontal overflow');
 console.log('PASS: live-source fictional Blueprint, '+pdf.getPageCount()+' PDF pages, checksum, reviewer approval, administrator release, owner-only private download, mobile link.');
}finally{
 await Promise.all(contexts.map(c=>c.close()));await browser.close();
 const cleanup=await Promise.all(users.map(u=>req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE')));
 assert(cleanup.every(r=>r.ok),'Fictional QA account cleanup failed');console.log('Fictional QA accounts cleaned; durable one-shot budget retained.');
}
