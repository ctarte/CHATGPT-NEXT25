import {NextResponse} from "next/server";
import Stripe from "stripe";
import {createClient} from "@/lib/supabase/server";
import {serverEnv,configuredTierPrices,checkoutAmounts,type CheckoutTier} from "@/lib/server/env";

export const dynamic="force-dynamic";
export const revalidate=0;
const headers={"Cache-Control":"private, no-store"};
function response(body:Record<string,unknown>,status=200){return NextResponse.json(body,{status,headers})}

// Read only: confirms the customer's own Stripe sandbox Checkout state, but
// does not create, modify, or grant any entitlement. The signed webhook remains
// the only mechanism that records a paid purchase.
export async function POST(req:Request){
 try{
  const supabase=await createClient();
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||!user)return response({code:"AUTH_REQUIRED"},401);
  let body:unknown;
  try{body=await req.json()}catch{return response({code:"INVALID_REQUEST"},400)}
  const id=body&&typeof body==="object"&&"sessionId" in body?(body as {sessionId?:unknown}).sessionId:null;
  if(typeof id!=="string"||!/^cs_test_[a-zA-Z0-9]{10,200}$/.test(id))return response({code:"INVALID_REQUEST"},400);
  const e=serverEnv();
  const stripe=new Stripe(e.stripeSecret);
  let session:Stripe.Checkout.Session;
  try{session=await stripe.checkout.sessions.retrieve(id)}catch{return response({code:"SESSION_UNAVAILABLE"},404)}
  if(session.livemode||session.mode!=="payment"||session.client_reference_id!==user.id||session.metadata?.user_id!==user.id)
   return response({code:"SESSION_UNAVAILABLE"},404);
  const tier=session.metadata?.purchase_tier as CheckoutTier|undefined;
  if(!tier||!Object.hasOwn(checkoutAmounts,tier)||session.metadata?.expected_price_id!==configuredTierPrices()[tier]||
    session.currency!=="usd"||session.amount_total!==checkoutAmounts[tier])
   return response({code:"SESSION_UNAVAILABLE"},404);
  return response({checkoutStatus:session.status,paymentStatus:session.payment_status,amount:session.amount_total,tier});
 }catch{return response({code:"STATUS_UNAVAILABLE"},503)}
}
