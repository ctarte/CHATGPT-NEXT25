import {NextResponse} from "next/server";
import Stripe from "stripe";
import {serverEnv,priceForTier,checkoutAmounts,type CheckoutTier} from "@/lib/server/env";
import {createClient} from "@/lib/supabase/server";
import {getPurchaseAccess} from "@/lib/entitlements";
import {admin,sameOrigin,noStore} from "@/lib/server/development-admin";
import {randomUUID} from "node:crypto";

export const dynamic="force-dynamic";
const reservationTable="dbd_checkout_attempts";
const columns="user_id,attempt_id,tier,session_id,deployment_origin,created_at";
type Attempt={user_id:string;attempt_id:string;tier:CheckoutTier;session_id:string|null;deployment_origin:string;created_at:string};
const originPattern=/^https:\/\/chatgpt-next-25-[a-z0-9]+-ct-next-25\.vercel\.app$/;
const result=(body:Record<string,unknown>,status=200)=>NextResponse.json(body,{status,headers:noStore});
function validSession(session:Stripe.Checkout.Session,a:Attempt){
 return !session.livemode&&session.mode==="payment"&&session.id.startsWith("cs_test_")&&session.client_reference_id===a.user_id&&
 session.metadata?.user_id===a.user_id&&session.metadata?.purchase_tier===a.tier&&session.metadata?.expected_price_id===priceForTier(a.tier)&&session.currency==="usd"&&session.amount_total===checkoutAmounts[a.tier];
}
function safeURL(session:Stripe.Checkout.Session){
 return session.url&&new URL(session.url).origin==="https://checkout.stripe.com"?session.url:null;
}
const tiers:CheckoutTier[]=["DISCOVERY","OPPORTUNITY_INTELLIGENCE","OPPORTUNITY_INTELLIGENCE_UPGRADE"];
function diagnosticCode(error:unknown){
 if(error instanceof Stripe.errors.StripeError)return "STRIPE_CHECKOUT_ERROR";
 if(error instanceof Error&&error.message.startsWith("Missing required environment variable:"))return "CHECKOUT_CONFIG_ERROR";
 return "CHECKOUT_SERVER_ERROR";
}
export async function POST(req:Request){
 try{
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:"Sign in before starting checkout.",code:"AUTH_REQUIRED"},{status:401});
  if(!sameOrigin(req))return result({error:"Invalid checkout request origin.",code:"INVALID_ORIGIN"},403);
  let body:unknown;
  try{body=await req.json()}catch{return NextResponse.json({error:"Select a purchase option.",code:"TIER_REQUIRED"},{status:400})}
  const tier=(body&&typeof body==="object"&&"tier" in body)?(body as {tier?:unknown}).tier:null;
  if(typeof tier!=="string"||!tiers.includes(tier as CheckoutTier))
   return NextResponse.json({error:"Invalid purchase option.",code:"INVALID_TIER"},{status:400});
  const selected=tier as CheckoutTier;
  const access=await getPurchaseAccess();
  if(!access.authenticated)return NextResponse.json({error:"Sign in before starting checkout.",code:"AUTH_REQUIRED"},{status:401});
  if(!access.verified)return NextResponse.json({error:"Unable to verify existing purchases. Please try again.",code:"ACCESS_VERIFICATION_UNAVAILABLE"},{status:503});
  if(access.reviewHold)return result({error:"Your purchase is under review. Your saved work remains intact; contact support before making another purchase.",code:"PAYMENT_REVIEW_REQUIRED"},403);
  if(access.opportunityIntelligence||(selected==="DISCOVERY"&&access.discovery))
   return NextResponse.json({error:"You already have access to this service.",code:"ALREADY_PURCHASED"},{status:409});
  if(selected==="OPPORTUNITY_INTELLIGENCE_UPGRADE"&&!access.discovery)
   return NextResponse.json({error:"Purchase Discovery before upgrading.",code:"DISCOVERY_REQUIRED"},{status:403});
  if(selected==="OPPORTUNITY_INTELLIGENCE"&&access.discovery)
   return NextResponse.json({error:"You already own Discovery. Choose the $400 upgrade.",code:"UPGRADE_AVAILABLE"},{status:409});

  const e=serverEnv();
  const priceId=priceForTier(selected);
  const stripe=new Stripe(e.stripeSecret);
  const price=await stripe.prices.retrieve(priceId);
  if(price.livemode||!price.active||price.currency!=="usd"||price.type!=="one_time"||price.unit_amount!==checkoutAmounts[selected])
   return NextResponse.json({error:"Checkout pricing is temporarily unavailable.",code:"PRICE_CONFIGURATION_MISMATCH"},{status:503});
  if(process.env.NEXT25_ALLOW_PREVIEW_ENTITLEMENT_WRITES!=="true")
   return NextResponse.json({error:"Test fulfillment is not enabled yet.",code:"FULFILLMENT_NOT_READY"},{status:503});
  const site=process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_URL?.endsWith(".vercel.app")?`https://${process.env.VERCEL_URL}`:undefined;
  if(!site)return NextResponse.json({error:"Checkout is temporarily unavailable.",code:"SITE_URL_MISSING"},{status:503});
  if(!originPattern.test(site))return result({error:"Isolated checkout is unavailable.",code:"SITE_URL_MISSING"},503);
  const db=admin();
  // One reservation for the entire purchase flow, including overlapping base
  // packages. The unique user key serializes concurrent browser requests.
  const find=async()=>{
   const r=await db.from(reservationTable).select(columns).eq("user_id",user.id).maybeSingle();
   if(r.error)throw r.error;return r.data as Attempt|null;
  };
  let attempt=await find();
  if(!attempt){
   const r=await db.from(reservationTable).insert({user_id:user.id,tier:selected,deployment_origin:site}).select(columns).single();
   if(r.error&&r.error.code!=="23505")throw r.error;
   attempt=r.error?await find():r.data as Attempt;
  }
  if(!attempt)return result({error:"Unable to reserve secure checkout. Try again.",code:"CHECKOUT_RETRY"},409);
  if(attempt.session_id){
   let previous=await stripe.checkout.sessions.retrieve(attempt.session_id);
   if(!validSession(previous,attempt))return result({error:"Unable to verify the existing checkout. Contact support.",code:"CHECKOUT_RECONCILIATION_REQUIRED"},503);
   if(previous.status==="open"&&previous.payment_status==="unpaid"){
    if(attempt.tier===selected){
     const url=safeURL(previous);
     return url?result({checkoutUrl:url}):result({error:"Unable to resume checkout.",code:"CHECKOUT_URL_MISSING"},503);
    }
    // Switching packages is an explicit new choice. Expire the previous
    // payable session first; if a payment wins the race, do not open another.
    try{previous=await stripe.checkout.sessions.expire(previous.id)}
    catch{previous=await stripe.checkout.sessions.retrieve(previous.id)}
   }
   if(previous.status==="complete"){
    const stored=await db.from("purchase_entitlements").select("id").eq("user_id",user.id).eq("stripe_session_id",previous.id).eq("payment_status","paid").maybeSingle();
    if(stored.error)throw stored.error;
    if(!stored.data)return result({error:"Your previous checkout is being verified. Please wait or contact support.",code:"CHECKOUT_PENDING"},409);
    // The previous purchase can unlock an upgrade, but not a duplicate full
    // price purchase. Recheck access after observing fulfillment.
    const refreshed=await getPurchaseAccess();
    if(!refreshed.verified||refreshed.reviewHold||refreshed.opportunityIntelligence||
      (selected==="DISCOVERY"&&refreshed.discovery)||(selected==="OPPORTUNITY_INTELLIGENCE"&&refreshed.discovery)||
      (selected==="OPPORTUNITY_INTELLIGENCE_UPGRADE"&&!refreshed.discovery))
     return result({error:"Your purchase access has changed. Return to your dashboard or choose the eligible upgrade.",code:"ACCESS_CHANGED"},409);
   }else if(previous.status!=="expired"||previous.payment_status!=="unpaid"){
    return result({error:"Your previous checkout is being verified. Please contact support if this persists.",code:"CHECKOUT_PENDING"},409);
   }
   // Compare-and-set on the old reservation. A different browser may already
   // have created the replacement; it must not be overwritten.
   const r=await db.from(reservationTable).update({attempt_id:randomUUID(),tier:selected,session_id:null,deployment_origin:site,created_at:new Date().toISOString()})
    .eq("user_id",user.id).eq("attempt_id",attempt.attempt_id).eq("session_id",attempt.session_id).select(columns).maybeSingle();
   if(r.error)throw r.error;
   if(!r.data)return result({error:"Your checkout has changed. Please try again.",code:"CHECKOUT_RETRY"},409);
   attempt=r.data as Attempt;
  }
  if(attempt.tier!==selected)return result({error:"Another package checkout is being prepared. Please try again in a moment.",code:"CHECKOUT_RETRY"},409);
  // Stripe retains idempotency keys for at least 24 hours. An unrecorded older
  // result requires service reconciliation rather than an unsafe second charge.
  if(Date.now()-Date.parse(attempt.created_at)>20*60*60*1000||!originPattern.test(attempt.deployment_origin))
   return result({error:"A previous checkout needs review. Please contact support before trying again.",code:"CHECKOUT_RECONCILIATION_REQUIRED"},409);
  // Recheck authorization before creating an additional session.
  const current=await getPurchaseAccess();
  if(!current.verified||current.reviewHold||current.opportunityIntelligence||(selected==="DISCOVERY"&&current.discovery)||
    (selected==="OPPORTUNITY_INTELLIGENCE"&&current.discovery)||(selected==="OPPORTUNITY_INTELLIGENCE_UPGRADE"&&!current.discovery))
   return result({error:"Your purchase access has changed. Please return to your dashboard.",code:"ACCESS_CHANGED"},409);
  const session=await stripe.checkout.sessions.create({
   mode:"payment",
   adaptive_pricing:{enabled:false},
   branding_settings:{display_name:"Discovered by Design™",background_color:"#fbfaf6",button_color:"#08233a",border_style:"rectangular"},
   line_items:[{price:priceId,quantity:1}],
   success_url:attempt.deployment_origin+"/dashboard?checkout=returned",
   cancel_url:attempt.deployment_origin+"/pricing?checkout=cancelled",
   client_reference_id:user.id,
   customer_email:user.email||undefined,
   metadata:{user_id:user.id,expected_price_id:priceId,purchase_tier:selected}
  },{idempotencyKey:"dbd-checkout-"+attempt.attempt_id});
  if(!validSession(session,attempt)||!safeURL(session))return result({error:"Unable to verify secure checkout.",code:"CHECKOUT_URL_MISSING"},503);
  const recorded=await db.from(reservationTable).update({session_id:session.id}).eq("user_id",user.id)
   .eq("attempt_id",attempt.attempt_id).is("session_id",null).select("session_id").maybeSingle();
  if(recorded.error)throw recorded.error;
  if(!recorded.data){
   const after=await find();
   if(after?.attempt_id!==attempt.attempt_id||after.session_id!==session.id)
    return result({error:"Your checkout has changed. Please try again.",code:"CHECKOUT_RETRY"},409);
  }
  return result({checkoutUrl:safeURL(session)});
 }catch(error){
  if(error instanceof Stripe.errors.StripeError&&(error.code==="idempotency_key_in_use"||error.type==="StripeIdempotencyError"))return result({error:"Secure checkout is being prepared. Please try again.",code:"CHECKOUT_RETRY"},409);
  const code=diagnosticCode(error);
  const stripeError=error instanceof Stripe.errors.StripeError?error:null;
  console.error("checkout_session_failed",{code,errorName:error instanceof Error?error.name:"UnknownError",stripeType:stripeError?.type||null,stripeCode:stripeError?.code||null,statusCode:stripeError?.statusCode||null});
  return NextResponse.json({error:"Unable to start checkout right now.",code},{status:500});
 }
}
