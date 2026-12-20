import {admin,sameOrigin} from "@/lib/server/development-admin";
import {json,UUID} from "@/lib/server/blueprint-delivery";
import {paymentOperator,caseEvents,verifyRestorableDispute,type Hold} from "@/lib/server/payment-review";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(){
 try{
  const op=await paymentOperator();if(!op)return json({error:"Payment administrator authorization required."},403);
  const db=admin();
  const r=await db.from("dbd_payment_review_holds").select("user_id,stripe_payment_intent_id,stripe_event_id,reason,held_at").neq("user_id",op.id).order("held_at").limit(50);
  if(r.error)throw r.error;
  const holds=await Promise.all((r.data||[]).map(async row=>{
   const hold=row as Hold,events=await caseEvents(hold);
   const history=await db.from("dbd_payment_review_decisions").select("decision,notes,reviewed_at").eq("user_id",hold.user_id).order("reviewed_at",{ascending:false}).limit(5);
   if(history.error)throw history.error;
   return {...hold,events,history:history.data||[],mayCheckRestoration:hold.reason==="DISPUTE"&&events.some(e=>e.stripe_event_id===hold.stripe_event_id)&&events.every(e=>e.reason==="DISPUTE")};
  }));
  return json({holds});
 }catch{return json({error:"Unable to load payment review cases."},503)}
}
export async function POST(req:Request){
 try{
  const op=await paymentOperator();if(!op||!sameOrigin(req))return json({error:"Payment administrator authorization required."},403);
  const b=await req.json().catch(()=>null);
  if(!b||typeof b.userId!=="string"||!UUID.test(b.userId)||b.userId===op.id||
     typeof b.heldAt!=="string"||!Number.isFinite(Date.parse(b.heldAt))||
     !Array.isArray(b.eventIds)||b.eventIds.length>200||b.eventIds.some((x:unknown)=>typeof x!=="string"||x.length>200)||
     !["CONFIRM_HOLD","RESTORE_VERIFIED_DISPUTE"].includes(b.decision)||typeof b.notes!=="string"||b.notes.trim().length<10||b.notes.trim().length>2000||
     b.confirm!==true)return json({error:"Select a case, acknowledge the decision, and enter review notes."},400);
  const db=admin(),r=await db.from("dbd_payment_review_holds").select("user_id,stripe_payment_intent_id,stripe_event_id,reason,held_at").eq("user_id",b.userId).maybeSingle();
  if(r.error)throw r.error;if(!r.data)return json({error:"The current review case was not found."},404);
  const hold=r.data as Hold,events=await caseEvents(hold),ids=events.map(x=>x.stripe_event_id).sort();
  if(new Date(b.heldAt).getTime()!==new Date(hold.held_at).getTime()||JSON.stringify([...b.eventIds].sort())!==JSON.stringify(ids))
   return json({error:"The review case has changed. Refresh before continuing."},409);
  if(b.decision==="RESTORE_VERIFIED_DISPUTE"&&!(await verifyRestorableDispute(hold,events)))
   return json({error:"Restoration requires every linked dispute to be verified as won, with no full refund. The account remains suspended."},409);
  const result=await db.rpc("dbd_record_payment_review_decision",{p_user_id:hold.user_id,p_reviewer_id:op.id,p_held_at:hold.held_at,
   p_expected_event_ids:ids,p_decision:b.decision,p_notes:b.notes.trim()});
  if(result.error)throw result.error;
  if(result.data!=="RECORDED")return json({error:"The review case changed or is not eligible. Refresh and review again."},409);
  return json({status:b.decision==="CONFIRM_HOLD"?"HOLD_CONFIRMED":"ACCESS_RESTORED"});
 }catch{return json({error:"Unable to verify or record the decision. The account remains suspended."},503)}
}
