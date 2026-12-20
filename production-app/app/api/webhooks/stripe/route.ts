import {developmentPublicConfig} from "@/lib/supabase/development-config";
import Stripe from "stripe";
import {createClient as createAdminClient} from "@supabase/supabase-js";
import {serverEnv,configuredTierPrices,checkoutAmounts,type CheckoutTier} from "@/lib/server/env";

function adminClient(){
 const {url}=developmentPublicConfig();
 const key=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
 if(process.env.VERCEL_ENV!=="preview"||!key||!key.startsWith("sb_secret_"))throw new Error("Server persistence is not configured.");
 return createAdminClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}

function report(outcome:string,status:number,message:string){
 if(process.env.VERCEL_ENV==="preview")console.info("dbd_sandbox_webhook",{outcome,status});
 return new Response(message,{status});
}

// A review hold is independent of the original paid transaction. Never clear it
// on a Checkout replay, successful dispute resolution, or later purchase.
async function recordPaymentReview(stripe:Stripe,event:Stripe.Event){
 let paymentIntent:string|null=null,reason:"FULL_REFUND"|"DISPUTE",objectId:string;
 const idOf=(value:string|{id:string}|null|undefined)=>typeof value==="string"?value:value?.id||null;
 if(event.type==="charge.dispute.created"||event.type==="charge.dispute.funds_withdrawn"){
  const dispute=event.data.object as Stripe.Dispute;objectId=dispute.id;
  paymentIntent=idOf(dispute.payment_intent);
  if(!paymentIntent){const chargeId=idOf(dispute.charge);if(chargeId)paymentIntent=idOf((await stripe.charges.retrieve(chargeId)).payment_intent)}
  reason="DISPUTE";
 }else{
  const object=event.data.object as Stripe.Charge|Stripe.Refund;
  const chargeId=event.type==="charge.refunded"?object.id:idOf((object as Stripe.Refund).charge);
  if(!chargeId)return report("refund_charge_missing",200,"ok");
  const charge=await stripe.charges.retrieve(chargeId);objectId=charge.id;
  if(charge.livemode||!charge.refunded||charge.amount_refunded<charge.amount||charge.amount<=0)return report("refund_not_full",200,"ok");
  // A pending or failed refund is not a confirmed full refund. Sum only
  // successful results and handle pagination, including multiple partials.
  let succeeded=0;
  for await(const refund of stripe.refunds.list({charge:charge.id,limit:100})){
   if(refund.status==="succeeded")succeeded+=refund.amount;
  }
  if(succeeded<charge.amount)return report("refund_not_confirmed",200,"ok");
  paymentIntent=idOf(charge.payment_intent);reason="FULL_REFUND";
 }
 if(!paymentIntent||!/^pi_[A-Za-z0-9]+$/.test(paymentIntent))return report("review_payment_missing",200,"ok");
 const db=adminClient();
 // Resolve the actual signed Stripe transaction, not a customer-provided ID.
 // Looking up Checkout also covers events arriving before fulfillment.
 const {data:paid,error}=await db.from("purchase_entitlements").select("user_id").eq("stripe_payment_intent_id",paymentIntent).limit(2);
 if(error)throw error;
 if(paid&&new Set(paid.map(x=>x.user_id)).size>1)throw new Error("Inconsistent transaction owner");
 let userId=paid?.[0]?.user_id as string|undefined;
 if(!userId){
  const sessions=await stripe.checkout.sessions.list({payment_intent:paymentIntent,limit:10});
  const candidates=sessions.data.filter(s=>!s.livemode&&s.id.startsWith("cs_test_")&&s.mode==="payment"&&s.client_reference_id&&s.client_reference_id===s.metadata?.user_id&&s.currency==="usd");
  const prices=configuredTierPrices();
  const matching=candidates.filter(s=>{
   const tier=s.metadata?.purchase_tier as CheckoutTier|undefined;
   return tier&&Object.hasOwn(checkoutAmounts,tier)&&s.metadata?.expected_price_id===prices[tier]&&s.amount_total===checkoutAmounts[tier];
  });
  if(matching.length!==1)return report("unrelated_review_event",200,"ok");
  userId=matching[0].client_reference_id||undefined;
 }
 if(!userId)return report("review_customer_missing",200,"ok");
 const result=await db.rpc("dbd_record_payment_review_event",{p_user_id:userId,p_payment_intent_id:paymentIntent,p_event_id:event.id,p_object_id:objectId,p_reason:reason});
 if(result.error){
  // Test account deletion can precede a delayed Stripe event. Do not resurrect it.
  if(result.error.code==="23503")return report("review_customer_deleted",200,"ok");
  throw result.error;
 }
 return report("payment_review_hold_recorded",200,"ok");
}

export async function POST(req:Request){
 const sig=req.headers.get("stripe-signature");
 if(!sig)return report("signature_missing",400,"Missing signature");
 let e:ReturnType<typeof serverEnv>;
 try{e=serverEnv()}catch{return report("configuration_missing",503,"Webhook not configured")}
 const stripe=new Stripe(e.stripeSecret);
 let event:Stripe.Event;
 try{event=stripe.webhooks.constructEvent(await req.text(),sig,e.stripeWebhook)}
 catch{return report("signature_invalid",400,"Invalid signature")}
 if(event.livemode)return report("live_event_refused",403,"Live events prohibited in Development");
 const reviewEvent=["charge.refunded","refund.created","refund.updated","charge.dispute.created","charge.dispute.funds_withdrawn"].includes(event.type);
 if(!reviewEvent&&event.type!=="checkout.session.completed"&&event.type!=="checkout.session.async_payment_succeeded")return report("event_not_fulfillable",200,"ok");
 // The separate Development database is enforced by adminClient. Keep this
 // additional gate closed until sandbox webhook delivery is configured.
 if(process.env.VERCEL_ENV==="preview"&&process.env.NEXT25_ALLOW_PREVIEW_ENTITLEMENT_WRITES!=="true")
  return report("fulfillment_disabled",503,"Preview entitlement persistence is disabled until test data is isolated");

 if(reviewEvent){try{return await recordPaymentReview(stripe,event)}catch{return report("payment_review_failed",500,"Unable to record payment review")}}
 const session=event.data.object as Stripe.Checkout.Session;
 const userId=session.client_reference_id;
 if(!userId||session.metadata?.user_id!==userId)return report("customer_reference_invalid",400,"Invalid customer reference");
 if(session.livemode||!session.id.startsWith("cs_test_")||session.mode!=="payment")return report("session_invalid",400,"Unexpected Checkout session");
 if(session.payment_status!=="paid")return report("payment_not_complete",200,"Payment not complete; access not granted");

 const tier=session.metadata?.purchase_tier;
 const prices=configuredTierPrices();
 const supported:CheckoutTier[]=["DISCOVERY","OPPORTUNITY_INTELLIGENCE","OPPORTUNITY_INTELLIGENCE_UPGRADE"];
 let entitlement:string;
 let priceId:string;
 if(tier&&supported.includes(tier as CheckoutTier)){
  const selected=tier as CheckoutTier;
  const configured=prices[selected];
  if(!configured||session.metadata?.expected_price_id!==configured)return report("product_mismatch",400,"Unexpected product");
  if(session.currency!=="usd"||session.amount_total!==checkoutAmounts[selected])return report("amount_mismatch",400,"Unexpected purchase amount");
  entitlement=selected;
  priceId=configured;
 }else if(!tier&&session.metadata?.expected_price_id===e.priceId){
  // Preserve verified checkout sessions created before tiered checkout was introduced.
  entitlement="FOUNDING_CLIENT";
  priceId=e.priceId;
 }else return report("purchase_type_unknown",400,"Unknown purchase type");

 let verified=false;
 try{
  const items=await stripe.checkout.sessions.listLineItems(session.id,{limit:10});
  verified=items.data.length===1&&items.data[0].price?.id===priceId&&items.data[0].quantity===1;
 }catch{return report("line_item_lookup_failed",500,"Unable to verify purchase")}
 if(!verified)return report("line_items_mismatch",400,"Unexpected purchase");

 try{
  const db=adminClient();
  if(entitlement==="OPPORTUNITY_INTELLIGENCE_UPGRADE"){
   const {data:prior,error:lookupError}=await db.from("purchase_entitlements")
    .select("id").eq("user_id",userId).eq("payment_status","paid").eq("entitlement","DISCOVERY").limit(1).maybeSingle();
   if(lookupError)return report("upgrade_lookup_failed",500,"Unable to verify upgrade eligibility");
   if(!prior)return report("upgrade_ineligible",400,"Upgrade requires Discovery");
  }
  const {error}=await db.from("purchase_entitlements").upsert({
   user_id:userId,
   stripe_session_id:session.id,
   stripe_event_id:event.id,
   stripe_payment_intent_id:typeof session.payment_intent==="string"?session.payment_intent:null,
   price_id:priceId,
   payment_status:"paid",
   entitlement
  },{onConflict:"stripe_session_id",ignoreDuplicates:true});
  if(error)throw error;
 }catch(error:unknown){
  const diagnostic=error&&typeof error==="object"?error as Record<string,unknown>:null;
  const code=diagnostic&&typeof diagnostic.code==="string"&&/^[A-Za-z0-9_]{1,32}$/.test(diagnostic.code)?diagnostic.code:"unknown";
  const status=diagnostic&&typeof diagnostic.status==="number"&&Number.isInteger(diagnostic.status)?diagnostic.status:null;
  const kind=diagnostic&&typeof diagnostic.name==="string"&&/^[A-Za-z]{1,40}$/.test(diagnostic.name)?diagnostic.name:"unknown";
  console.error("Stripe purchase persistence failed",{code,status,kind});
  return report("persistence_failed",500,"Unable to record purchase");
 }
 return report("verified_purchase_recorded_or_already_present",200,"ok");
}
