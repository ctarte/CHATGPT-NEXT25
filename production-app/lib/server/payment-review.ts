import "server-only";
import Stripe from "stripe";
import {admin} from "@/lib/server/development-admin";
import {signedIn} from "@/lib/server/blueprint-delivery";
import {serverEnv} from "@/lib/server/env";
export type Hold={user_id:string;stripe_payment_intent_id:string;stripe_event_id:string;reason:string;held_at:string};
export type ReviewEvent={stripe_event_id:string;stripe_payment_intent_id:string;stripe_object_id:string;reason:string;received_at:string};
export async function paymentOperator(){
 const user=await signedIn();
 return user?.app_metadata?.dbd_payment_role==="admin"?{id:user.id}:null;
}
export async function caseEvents(hold:Hold){
 const since=new Date(Date.parse(hold.held_at)-1000).toISOString();
 const r=await admin().from("dbd_payment_review_events").select("stripe_event_id,stripe_payment_intent_id,stripe_object_id,reason,received_at")
  .eq("user_id",hold.user_id).gte("received_at",since).order("stripe_event_id").limit(201);
 if(r.error||!r.data||r.data.length>200)throw new Error("Review event lookup failed.");
 return r.data as ReviewEvent[];
}
const idOf=(x:string|{id:string}|null|undefined)=>typeof x==="string"?x:x?.id||null;
export async function verifyRestorableDispute(hold:Hold,events:ReviewEvent[]){
 // A refund, missing event record, lost or pending dispute, ambiguous Stripe
 // response, or subsequently refunded charge never restores paid services.
 if(hold.reason!=="DISPUTE"||!events.some(e=>e.stripe_event_id===hold.stripe_event_id)||events.some(e=>e.reason!=="DISPUTE"))return false;
 const stripe=new Stripe(serverEnv().stripeSecret);
 const unique=new Map(events.map(e=>[e.stripe_object_id,e]));
 for(const e of unique.values()){
  if(!/^dp_[A-Za-z0-9]+$/.test(e.stripe_object_id))return false;
  const dispute=await stripe.disputes.retrieve(e.stripe_object_id);
  if(dispute.livemode||dispute.status!=="won"||idOf(dispute.payment_intent)!==e.stripe_payment_intent_id)return false;
  const chargeId=idOf(dispute.charge);if(!chargeId)return false;
  const charge=await stripe.charges.retrieve(chargeId);
  if(charge.livemode||!charge.paid||!charge.captured||charge.refunded||charge.amount_refunded>=charge.amount||idOf(charge.payment_intent)!==e.stripe_payment_intent_id)return false;
 }
 return true;
}
