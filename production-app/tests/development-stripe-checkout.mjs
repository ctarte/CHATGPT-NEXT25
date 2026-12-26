import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
// ONLY the isolated Development database and Stripe host test sessions.
const base='https://gkscvibcubqkzehvxmjn.supabase.co';
const pub='sb_publishable_LSt44gaKTH8OT5kYWv_2dg_wHsNsmuN';
const secret=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
const preview=process.env.DBD_PREVIEW_URL;
const bypass=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const endpoint='https://chatgpt-next-25-git-work-checkout-entitlement-ee06eb-ct-next-25.vercel.app';
assert(secret?.startsWith('sb_secret_')&&bypass,'Missing isolated Development credentials');
assert(/^https:\/\/chatgpt-next-25-[a-z0-9]+-ct-next-25\.vercel\.app$/.test(preview||''),'Expected pinned Development deployment');
async function req(path,key,token,method='GET',body){
 const r=await fetch(base+path,{method,headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,ok:r.ok,data:await r.json().catch(()=>null)};
}
async function poll(fn,ms=120000){
 const stop=Date.now()+ms;
 do{const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,2000));}while(Date.now()<stop);
 throw new Error('Timed out waiting for verified sandbox webhook fulfillment');
}
const users=[];
const browser=await chromium.launch();
try{
 const missing=await fetch(endpoint+'/api/webhooks/stripe?x-vercel-protection-bypass='+encodeURIComponent(bypass),{method:'POST',body:'{}',redirect:'manual'});
 assert.equal(missing.status,400,'Development webhook is not reachable or does not enforce signatures');
 assert.equal(await missing.text(),'Missing signature','Development webhook did not respond with expected signature rejection');
 console.log('PASS: sandbox webhook route reachable; unsigned request rejected');
 for(const [name,tier,amount] of [['Elena Mitchell','DISCOVERY',59500],[process.env.DBD_REFUND_ONLY==='true'?`Fictional Refund Acceptance run ${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`:'Robert Hayes','OPPORTUNITY_INTELLIGENCE',99500]]){
  const email='dbd-'+randomUUID()+'@example.com',password=randomUUID()+'Aa1!';
  const created=await req('/auth/v1/admin/users',secret,null,'POST',{email,password,email_confirm:true,user_metadata:{full_name:name}});
  assert(created.ok&&created.data?.id,'Synthetic account creation failed: '+created.status);
  users.push({id:created.data.id,email,password,name,tier,amount});
 }
 const disputeEmail='dbd-'+randomUUID()+'@example.com',disputePassword=randomUUID()+'Aa1!';
 const disputeUser=await req('/auth/v1/admin/users',secret,null,'POST',{email:disputeEmail,password:disputePassword,email_confirm:true,user_metadata:{full_name:'Fictional Dispute Review'}});
 assert(disputeUser.ok&&disputeUser.data?.id);
 const dispute={id:disputeUser.data.id,email:disputeEmail,password:disputePassword,name:'Fictional Dispute Review',tier:'OPPORTUNITY_INTELLIGENCE',amount:99500,dispute:true};
 const scenarios=process.env.DBD_REFUND_ONLY==='true'?[users[1]]:process.env.DBD_DISPUTE_ONLY==='true'?[dispute]:[users[0],{...users[0],tier:'OPPORTUNITY_INTELLIGENCE_UPGRADE',amount:40000},dispute,users[1]];users.push(dispute);
 let previousSession=null;
 for(const u of scenarios){
  const upgrade=u.tier==='OPPORTUNITY_INTELLIGENCE_UPGRADE';
  const expectedPrior=upgrade?1:0;
  const context=await browser.newContext({viewport:u.tier==='OPPORTUNITY_INTELLIGENCE'?{width:390,height:844}:{width:1440,height:900},isMobile:false,hasTouch:u.tier==='OPPORTUNITY_INTELLIGENCE'});
  try{
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin===preview){await route.continue({headers:{...request.headers(),'x-vercel-protection-bypass':bypass}});}
    else if(url.origin===base||url.hostname==='stripe.com'||url.hostname.endsWith('.stripe.com')||url.hostname==='stripe.network'||url.hostname.endsWith('.stripe.network')||url.hostname==='stripecdn.com'||url.hostname.endsWith('.stripecdn.com')||url.hostname==='link.com'||url.hostname.endsWith('.link.com')||['GET','HEAD','OPTIONS'].includes(request.method()))await route.continue();
    else await route.abort();
   });
   const page=await context.newPage();
   if(u.tier==='DISCOVERY'){
    await page.goto(preview+'/pricing');
    await page.getByRole('button',{name:'Continue to secure checkout →',exact:true}).first().click();
    await page.waitForURL(preview+'/auth/sign-in?returnTo=pricing',{timeout:30000});
   }else await page.goto(preview+'/auth/sign-in');
   let form=page.locator('form.signin-form').filter({has:page.getByRole('button',{name:'Sign in securely'})});
   await form.getByLabel('Email address',{exact:true}).fill(u.email);
   await form.getByLabel('Password',{exact:true}).fill(u.password);
   await page.getByRole('button',{name:'Sign in securely'}).click();
   if(u.tier==='DISCOVERY'){
    await page.waitForURL(preview+'/pricing',{timeout:30000});
    console.log('PASS: signed-out purchase routes through sign-in and returns to pricing');
    await page.goto(preview+'/dashboard',{waitUntil:'domcontentloaded'});
   }else await page.waitForURL(preview+'/dashboard',{timeout:30000});
   const paidBanner=page.getByText(/^(FOUNDING CLIENT ACCESS|DISCOVERY ACCESS|DISCOVERY \+ OPPORTUNITY INTELLIGENCE ACCESS)$/);
   async function ownEntitlements(){
    const a=await req('/rest/v1/purchase_entitlements?user_id=eq.'+u.id+'&select=user_id,entitlement,stripe_session_id,payment_status,price_id',secret,null);
    assert(a.ok,'Entitlement lookup failed: '+a.status);return a.data;
   }
   assert.equal((await ownEntitlements()).length,expectedPrior,'Unexpected starting entitlement count');
   await page.goto(preview+'/dashboard?checkout=returned');
   assert.equal(await paidBanner.count(),expectedPrior,'Return URL alone changed access');
   const createCheckout=tier=>page.evaluate(async tier=>{const r=await fetch('/api/checkout/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tier})});return {status:r.status,body:await r.json()};},tier);
   if(expectedPrior===0){
    const ineligible=await createCheckout('OPPORTUNITY_INTELLIGENCE_UPGRADE');
    assert.equal(ineligible.status,403,'An unpaid customer could access the $400 upgrade');
    assert.equal(ineligible.body.code,'DISCOVERY_REQUIRED');
   }else{
    assert.equal((await createCheckout('DISCOVERY')).body.code,'ALREADY_PURCHASED');
    assert.equal((await createCheckout('OPPORTUNITY_INTELLIGENCE')).body.code,'UPGRADE_AVAILABLE');
   }
   if(u.tier==='OPPORTUNITY_INTELLIGENCE'&&previousSession){
    const foreign=await page.evaluate(async sessionId=>{const r=await fetch('/api/checkout/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});return r.status},previousSession);
    assert.equal(foreign,404,'A customer could see another Stripe session');
   }
   let switchedSessionId=null;
   if(u.tier==='DISCOVERY'){
    const simultaneously=await Promise.all([createCheckout('DISCOVERY'),createCheckout('DISCOVERY')]);
    assert(simultaneously.every(a=>a.status===200||a.status===409),'Unexpected concurrent checkout error');
    const successful=simultaneously.filter(a=>a.status===200);
    assert(successful.length>=1&&new Set(successful.map(a=>a.body.checkoutUrl)).size===1,'Concurrent checkout created multiple payable sessions');
    const cancelled=successful[0];
    const resumed=await createCheckout('DISCOVERY');
    assert.equal(resumed.body.checkoutUrl,cancelled.body.checkoutUrl,'Same-tier checkout did not reuse its session');
    console.log('PASS: concurrent purchase attempts and retries share a single payable session');
    const cancelledUrl=new URL(cancelled.body.checkoutUrl);
    assert(cancelledUrl.origin==='https://checkout.stripe.com'&&cancelledUrl.pathname.includes('cs_test_'),'Refused non-sandbox cancellation');
    const cancelledId=cancelledUrl.pathname.match(/cs_test_[A-Za-z0-9]+/)?.[0];
    assert(cancelledId);
    await page.goto(cancelledUrl.toString(),{waitUntil:'domcontentloaded'});
    const cancel=page.locator('a[href*="checkout=cancelled"]').or(page.getByRole('link',{name:/back to|return to|cancel/i})).or(page.getByRole('button',{name:/back to|return to|cancel/i})).first();
    await cancel.waitFor({state:'visible',timeout:30000});
    await cancel.click();
    await page.waitForURL(url=>url.origin===preview&&url.pathname==='/pricing'&&url.searchParams.get('checkout')==='cancelled',{timeout:60000});
    const cancelledStatus=await page.evaluate(async sessionId=>{const r=await fetch('/api/checkout/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});return {status:r.status,body:await r.json()}},cancelledId);
    assert(cancelledStatus.status===200&&cancelledStatus.body.paymentStatus==='unpaid','Cancelled checkout was not unpaid');
    assert.equal((await ownEntitlements()).length,0,'Cancelled checkout granted access');
    console.log('PASS: actual Stripe cancellation return, unpaid status, and no entitlement');
    const switched=await createCheckout('OPPORTUNITY_INTELLIGENCE');
    assert.equal(switched.status,200,'Package switching failed: '+switched.body.code);
    const switchedURL=new URL(switched.body.checkoutUrl);assert(switchedURL.origin==='https://checkout.stripe.com');
    switchedSessionId=switchedURL.pathname.match(/cs_test_[A-Za-z0-9]+/)?.[0];assert(switchedSessionId&&switchedSessionId!==cancelledId);
    const state=await page.evaluate(async sessionId=>{const r=await fetch('/api/checkout/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});return r.json()},cancelledId);
    assert(state.checkoutStatus==='expired'&&state.paymentStatus==='unpaid','Previous overlapping checkout was not safely expired');
   }
   const checkout=await createCheckout(u.tier);
   assert(checkout.status===200,'Sandbox checkout creation failed: '+checkout.status+' '+checkout.body.code);
   const url=new URL(checkout.body.checkoutUrl);
   assert(url.origin==='https://checkout.stripe.com'&&url.pathname.includes('cs_test_'),'Refused non-test or unrecognized Checkout session');
   const sessionId=url.pathname.match(/cs_test_[A-Za-z0-9]+/)?.[0];
   assert(sessionId,'No test session identifier');
   if(u.tier==='DISCOVERY'){
    previousSession=sessionId;
    const state=await page.evaluate(async sessionId=>{const r=await fetch('/api/checkout/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});return r.json()},switchedSessionId);
    assert(state.checkoutStatus==='expired'&&state.paymentStatus==='unpaid','Switching back left another package payable');
    console.log('PASS: switching package expires each previous unpaid Checkout session');
   }
   console.log(u.tier+': verified cs_test checkout session created');
   const statusPage=await context.newPage();
   await statusPage.goto(preview+'/dashboard');
   async function checkoutState(){
    return statusPage.evaluate(async sessionId=>{const r=await fetch('/api/checkout/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});return {status:r.status,body:await r.json()};},sessionId);
   }
   const initialStatus=await checkoutState();
   assert(initialStatus.status===200&&initialStatus.body.paymentStatus==='unpaid'&&initialStatus.body.checkoutStatus==='open'&&initialStatus.body.amount===u.amount,'Actual Stripe checkout status verification failed before payment: '+initialStatus.status);
   console.log(u.tier+': authenticated own Stripe session read confirmed open/unpaid, amount correct');

   await page.goto(url.toString(),{waitUntil:'domcontentloaded',timeout:60000});
   assert(page.url().startsWith('https://checkout.stripe.com/'),'Unexpected checkout host');
   // Checkout dynamically renders fields; look at the visible main document
   // and embedded Stripe frames without assuming the old Checkout DOM.
   async function field(selectors,timeout=0){
    const deadline=Date.now()+timeout;
    do{
     for(const frame of page.frames()){
      const candidates=frame.locator(selectors);
      for(let n=0;n<Math.min(await candidates.count().catch(()=>0),10);n++){
       const candidate=candidates.nth(n);
       if(await candidate.isVisible().catch(()=>false))return candidate;
      }
     }
     if(Date.now()<deadline)await page.waitForTimeout(400);
    }while(Date.now()<deadline);
    return null;
   }
   function safeDiagnostic(str){return String(str||'').replace(/cs_test_[A-Za-z0-9]+/g,'cs_test_[redacted]').replace(/dbd-[A-Za-z0-9-]+@example\.com/g,'fictional@example.com').slice(0,600);}
   const selectors='#payment-numberInput,#cardNumber,input[autocomplete="cc-number"],input[name="cardNumber"],input[name="cardnumber"],input[placeholder*="1234"]';
   let number=await field(selectors,5000);
   if(!number){
    for(const frame of page.frames()){
     const cardOption=frame.getByText('Card',{exact:true}).first();
     if(await cardOption.isVisible().catch(()=>false))await cardOption.click().catch(()=>{});
    }
    number=await field(selectors,35000);
   }
   if(!number){
    console.log('Checkout layout diagnostic: title='+safeDiagnostic(await page.title()));
    for(const frame of page.frames()){
     const summary=await frame.evaluate(()=>({headings:[...document.querySelectorAll('h1,h2,h3,[role=heading]')].map(x=>(x.textContent||'').trim()).slice(0,10),inputs:[...document.querySelectorAll('input')].map(n=>({name:n.name,id:n.id,type:n.type,placeholder:n.placeholder,autocomplete:n.autocomplete})).slice(0,20),buttons:[...document.querySelectorAll('button')].map(x=>(x.textContent||'').trim()).slice(0,15),text:(document.body?.innerText||'').slice(0,350)})).catch(()=>null);
     console.log('Checkout frame '+safeDiagnostic(JSON.stringify(summary)));
    }
    throw new Error('Visible Stripe card input not found; no payment submitted');
   }
   // The current hosted form defaults to optional Link enrollment, which
   // requires a phone number. These are fictional guest-card test customers:
   // do not create a wallet account or retain any payment information.
   const saveInfo=await field('#payment-linkOptInInput,input[name="linkOptIn"],input[type="checkbox"][id*="linkOptIn"]',2000);
   if(saveInfo)await saveInfo.uncheck();
   // Confirm amount before supplying exclusively fictitious Stripe test card details.
   await page.getByText(/Discovered by Design/i).first().waitFor({state:'visible',timeout:15000});
   const amountText=String.fromCharCode(36)+(u.amount/100).toFixed(2);
   const amountVisible=await page.getByText(amountText,{exact:true}).first().isVisible().catch(()=>false);
   assert(amountVisible,'Checkout price mismatch: '+u.tier);
   await number.fill(u.dispute?'4061219946393810':'4242424242424242');
   const expiry=await field('#payment-expiryInput,#cardExpiry,input[autocomplete="cc-exp"],input[name="cardExpiry"],input[name="exp-date"],input[placeholder*="MM / YY"]',10000);
   const cvc=await field('#payment-cvcInput,#cardCvc,input[autocomplete="cc-csc"],input[name="cardCvc"],input[name="cvc"],input[placeholder="CVC"]',10000);
   assert(expiry&&cvc,'Card expiry or CVC field not visible');
   await expiry.fill('1230');
   await cvc.fill('123');
   const cardName=await field('#payment-nameInput,#billingName,input[autocomplete="cc-name"],input[name="billingName"]',3000);
   if(cardName)await cardName.fill(u.name);
   const country=await field('#payment-countryInput,#billingCountry,select[autocomplete="country"]',1000);
   if(country)await country.selectOption('US');
   const zip=await field('#payment-postalCodeInput,#billingPostalCode,input[autocomplete="postal-code"]',3000);
   if(zip)await zip.fill('06450');
   const emailField=await field('#email,input[autocomplete="email"]',1000);
   if(emailField&&!(await emailField.inputValue()))await emailField.fill(u.email);
   // Stripe uses both native submit buttons and JavaScript-managed buttons.
   // Prefer a visible exact Pay action (never an alternate wallet or upsell).
   let submit=null;
   const deadline=Date.now()+20000;
   do{
    for(const frame of page.frames()){
     const candidates=frame.getByRole('button',{name:/^Pay(?:\s+\$[\d,.]+|\s+now)?$/i});
     for(let i=0;i<await candidates.count().catch(()=>0);i++){
      const b=candidates.nth(i);
      if(await b.isVisible().catch(()=>false)){submit=b;break;}
     }
     if(submit)break;
    }
    if(!submit){
     submit=await field('button[data-testid="hosted-payment-submit-button"],button[data-testid="submit-button"],button.SubmitButton,button#submit,button[type="submit"]');
     if(submit){
      const label=((await submit.innerText().catch(()=>''))||'').trim();
      const aria=(await submit.getAttribute('aria-label').catch(()=>null))||'';
      if(!/^Pay(?:\s|$)/i.test(label)&&!/^Pay(?:\s|$)/i.test(aria))submit=null;
     }
    }
    if(!submit)await page.waitForTimeout(400);
   }while(!submit&&Date.now()<deadline);
   if(!submit){
    for(const frame of page.frames()){
     const summary=await frame.evaluate(()=>[...document.querySelectorAll('button,[role=button],input[type=submit]')].map(x=>({tag:x.tagName,id:x.id,type:x.getAttribute('type'),text:(x.textContent||'').trim().slice(0,120),label:x.getAttribute('aria-label'),testId:x.getAttribute('data-testid'),disabled:x.disabled===true,visible:!!x.getClientRects().length})).slice(0,30)).catch(()=>null);
     console.log('Checkout payment action diagnostic: '+safeDiagnostic(JSON.stringify(summary)));
    }
    throw new Error('Visible Stripe Pay action not found; no payment submitted');
   }
   console.log(u.tier+': test amount verified, communicating simulated card payment to Stripe');
   await submit.click();
   // Webhook is the authority. Do not write or synthesize an entitlement here.
   let lastState='';
   const entitlement=await poll(async()=>{
    const status=await checkoutState();
    const state=status.status===200?status.body.checkoutStatus+'/'+status.body.paymentStatus:'HTTP '+status.status;
    if(state!==lastState){console.log(u.tier+': verified Stripe session state '+state);lastState=state;}
    const records=await ownEntitlements();
    if(status.status===200&&status.body.paymentStatus==='paid')return records.find(x=>x.stripe_session_id===sessionId);
    return null;
   },90000).catch(async e=>{
    // Only observe visible status/error text, without dumping private values.
    const errors=await page.locator('[role=alert],.FieldError,.ErrorMessage').allTextContents().catch(()=>[]);
    const origin=await page.evaluate(()=>location.origin).catch(()=>'(unavailable)');
    console.log(u.tier+': final Stripe status='+lastState+'; browser origin='+origin+'; visible alerts='+safeDiagnostic(errors.join(' | ')));
    throw e;
   });
   assert(entitlement.payment_status==='paid'&&entitlement.entitlement===u.tier&&entitlement.user_id===u.id,'Wrong verified entitlement');
   assert.equal((await ownEntitlements()).length,expectedPrior+1,'Duplicate fulfillment records');
   // A complete/paid session and webhook can arrive before Stripe's browser
   // redirect. Never race that redirect with a forced navigation of the same page.
   await page.waitForURL(target=>target.origin===preview&&target.pathname==='/dashboard'&&target.searchParams.get('checkout')==='returned',{waitUntil:'domcontentloaded',timeout:60000});
   console.log(u.tier+': actual Stripe success return reached the pinned Development dashboard');
   async function verifyReviewHold(reason){
    const held=await poll(async()=>{const r=await req('/rest/v1/dbd_payment_review_holds?user_id=eq.'+u.id+'&select=reason',secret,null);assert(r.ok);return r.data?.[0]?.reason===reason?r.data[0]:null},reason==='FULL_REFUND'?900000:120000);
    assert(held);
    const reversalEvents=await req('/rest/v1/dbd_payment_review_events?user_id=eq.'+u.id+'&select=reason,stripe_event_id,stripe_payment_intent_id',secret,null);
    assert(reversalEvents.ok&&reversalEvents.data.some(e=>e.reason===reason),'Signed Stripe reversal was not recorded in the immutable event history');
    await statusPage.reload({waitUntil:'domcontentloaded'});await statusPage.getByRole('heading',{name:'Your purchase is under review.'}).waitFor({timeout:30000});
    const payment=await createCheckout('DISCOVERY');assert.equal(payment.status,403);assert.equal(payment.body.code,'PAYMENT_REVIEW_REQUIRED');
    const status=await statusPage.evaluate(async()=>{const r=await fetch('/api/discovery/access',{cache:'no-store'});return r.json()});assert.equal(status.hasDiscovery,false);assert.equal(status.hasOpportunityIntelligence,false);
    const visible=await statusPage.evaluate(async()=>{const r=await fetch('/api/blueprint-delivery',{cache:'no-store'});return r.json()});assert.equal(visible.downloadAvailable,false);assert.equal(visible.status,'PAYMENT_REVIEW_REQUIRED');
    assert.equal((await ownEntitlements()).length,expectedPrior+1,'Review hold deleted the payment record');
    const other=users.find(v=>v.id!==u.id);const unrelated=await req('/rest/v1/dbd_payment_review_holds?user_id=eq.'+other.id+'&select=reason',secret,null);assert(unrelated.ok&&unrelated.data.length===0,'Refund affected unrelated fictional account');
    console.log('PASS '+reason+': signed Stripe reversal webhook placed account on review hold; paid access, repurchase, and future PDF downloads denied; historical purchase preserved');
   }
   if(u.dispute){await verifyReviewHold('DISPUTE');await statusPage.close();continue;}
   // The first returned dashboard can render while fulfillment is in flight.
   // Re-read the verified access in the independent, already authenticated tab.
   await statusPage.reload({waitUntil:'domcontentloaded'});
   const expectedBanner=u.tier==='DISCOVERY'?'DISCOVERY ACCESS':'DISCOVERY + OPPORTUNITY INTELLIGENCE ACCESS';
   await statusPage.getByText(expectedBanner,{exact:true}).waitFor({timeout:30000});
   const a=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email:u.email,password:u.password});
   assert(a.ok&&a.data?.access_token,'Failed to verify fictional signed-in user');
   const visible=await req('/rest/v1/purchase_entitlements?select=user_id,entitlement',pub,a.data.access_token);
   assert(visible.ok&&visible.data.length===expectedPrior+1&&visible.data.every(e=>e.user_id===u.id)&&visible.data.some(e=>e.entitlement===u.tier),'Paid customer could not see only own entitlement');
   const privateAttempts=await req('/rest/v1/dbd_checkout_attempts?select=session_id',pub,a.data.access_token);
   assert(!privateAttempts.ok,'Customer can query server-only checkout reservations');
   const other=users.find(v=>v.id!==u.id);
   const foreign=await req('/rest/v1/purchase_entitlements?select=entitlement&user_id=eq.'+other.id,pub,a.data.access_token);
   assert(foreign.ok&&foreign.data.length===0,'Cross-customer paid access exposed');
   const delivery=await page.evaluate(async()=>{const r=await fetch('/api/blueprint-delivery',{cache:'no-store'});return {status:r.status,body:await r.json()};});
   assert(delivery.status===200&&delivery.body.status==='IN_PROGRESS'&&delivery.body.downloadAvailable===false,'Final Blueprint released without approval');
   const duplicate=await createCheckout(u.tier);
   assert(duplicate.status===409&&duplicate.body.code==='ALREADY_PURCHASED','Duplicate purchase not blocked after fulfillment');
   console.log('PASS '+u.tier+': Stripe sandbox payment, signed webhook, correct unique purchase, dashboard access, customer isolation, unreleased Blueprint lock and duplicate-purchase rejection');
   if(u.tier==='OPPORTUNITY_INTELLIGENCE'&&process.env.DBD_REFUND_ACCEPTANCE==='true'){
    // Optional real refund acceptance: a separately authorized sandbox operator
    // refunds this unique fictional transaction while the workflow verifies it.
    console.log('REFUND_ACCEPTANCE_READY: unique fictional sandbox transaction; await authorized sandbox refund.');
    await verifyReviewHold('FULL_REFUND');
   }
   await statusPage.close();
  }finally{await context.close();}
 }
}finally{
 await browser.close();
 const cleanup=await Promise.all(users.map(u=>req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE')));
 assert(cleanup.every(r=>r.ok),'Fictional account cleanup failed');
 console.log('Fictional Development accounts cleaned; Stripe sandbox payment events retained as test audit evidence.');
}
