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
const users=[];
try{
 for(const [name,tier] of [['Fictional Elena Mitchell','DISCOVERY'],['Fictional Robert Hayes','OPPORTUNITY_INTELLIGENCE']]){
  const email='dbd-'+randomUUID()+'@example.com',password=randomUUID()+'Aa1!';
  const created=await req('/auth/v1/admin/users',secret,null,'POST',{email,password,email_confirm:true,user_metadata:{full_name:name},app_metadata:{dbd_test_fixture:true}});
  assert(created.ok&&created.data?.id,'Development account creation failed: '+created.status+' code='+String(created.data?.error_code??created.data?.code??'unknown').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,80));
  const u={id:created.data.id,email,password,tier};users.push(u);
  const login=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email,password});
  assert(login.ok&&login.data?.user?.id===u.id,'Password authentication failed: '+login.status);
  u.token=login.data.access_token;
  const unpaid=await req('/rest/v1/purchase_entitlements?select=id',pub,u.token);assert(unpaid.ok&&unpaid.data.length===0,'Unexpected entitlement before fixture grant');
  // The approved customer journey permits an authenticated customer to save
  // their own round-one journal before purchase. It does not grant paid
  // entitlement, authorize advancing rounds, or release a Blueprint.
  const unauthorized=await req('/rest/v1/discovery_records',pub,u.token,'POST',{user_id:u.id,version:2,record:{round:2,acceptanceMarker:'invalid initial round'}});
  assert.equal(unauthorized.status,403,'Customer could start an unauthorized round');
  const journal=await req('/rest/v1/discovery_records',pub,u.token,'POST',{user_id:u.id,version:2,record:{round:1,acceptanceMarker:name}});
  assert(journal.ok,'Customer round-one journal save failed: '+journal.status+' code='+String(journal.data?.code||'unknown'));
  const skip=await req('/rest/v1/discovery_records?user_id=eq.'+u.id,pub,u.token,'PATCH',{record:{round:2,acceptanceMarker:'unauthorized round change'}});
  assert.equal(skip.status,403,'Direct customer round advancement not blocked');
  const grant={user_id:u.id,stripe_session_id:'cs_test_fixture_'+randomUUID(),stripe_event_id:'evt_fixture_'+randomUUID(),price_id:'price_fixture_only',payment_status:'paid',entitlement:tier};
  const forge=await req('/rest/v1/purchase_entitlements',pub,u.token,'POST',grant);assert(!forge.ok,'Customer could grant their own purchase entitlement');
  // Server-only synthetic entitlement: payment issuance is independently
  // tested through genuine sandbox Stripe Checkout and signed webhooks.
  const fixture=await req('/rest/v1/purchase_entitlements',secret,null,'POST',grant);assert(fixture.ok,'Fixture entitlement grant failed: '+fixture.status);
  const record=await req('/rest/v1/discovery_records?user_id=eq.'+u.id,pub,u.token,'PATCH',{record:{round:1,acceptanceMarker:name}});
  assert(record.ok&&record.data.length===1,'Own paid record save failed: '+record.status);
  console.log(name+': authentication, legitimate round-one journal, unauthorized round and forged entitlement denial passed');
 }
 for(const [a,b] of [[users[0],users[1]],[users[1],users[0]]]){
  const read=await req('/rest/v1/discovery_records?select=user_id,record',pub,a.token);
  assert(read.ok&&read.data.length===1&&read.data[0].user_id===a.id,'Record isolation failed');
  const update=await req('/rest/v1/discovery_records?user_id=eq.'+b.id,pub,a.token,'PATCH',{record:{round:1,acceptanceMarker:'unauthorized'}});
  assert(update.ok&&update.data.length===0,'Cross-user update not blocked');
  const paid=await req('/rest/v1/purchase_entitlements?select=user_id,entitlement,payment_status',pub,a.token);
  assert(paid.ok&&paid.data.length===1&&paid.data[0].user_id===a.id&&paid.data[0].entitlement===a.tier&&paid.data[0].payment_status==='paid','Entitlement isolation failed');
  const logout=await req('/auth/v1/logout',pub,a.token,'POST');assert(logout.ok,'Sign out failed');
  const again=await req('/auth/v1/token?grant_type=password',pub,null,'POST',{email:a.email,password:a.password});
  assert(again.ok,'Return sign-in failed');a.token=again.data.access_token;
  const restored=await req('/rest/v1/discovery_records?select=user_id,record',pub,a.token);
  assert(restored.ok&&restored.data.length===1&&restored.data[0].user_id===a.id&&restored.data[0].record.acceptanceMarker!=='unauthorized','Saved record restoration failed');
  console.log('Cross-customer Discovery and entitlement isolation and return sign-in passed');
 }
}finally{
 for(const u of users){
  if(u.token)await req('/auth/v1/logout',pub,u.token,'POST');
  const removed=await req('/auth/v1/admin/users/'+u.id,secret,null,'DELETE');
  assert(removed.ok,'Synthetic account cleanup failed: '+removed.status);
 }
}
