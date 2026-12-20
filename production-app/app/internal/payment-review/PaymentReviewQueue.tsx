"use client";
import {useEffect,useState} from "react";
type Hold={user_id:string;reason:string;held_at:string;stripe_payment_intent_id:string;stripe_event_id:string;mayCheckRestoration:boolean;events:{stripe_event_id:string;stripe_object_id:string;reason:string;received_at:string}[];history:{decision:string;notes:string;reviewed_at:string}[]};
export default function PaymentReviewQueue(){
 const [holds,setHolds]=useState<Hold[]>([]),[ready,setReady]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[notes,setNotes]=useState<Record<string,string>>({}),[confirm,setConfirm]=useState<Record<string,boolean>>({}),[busy,setBusy]=useState(false);
 async function refresh(){try{const r=await fetch("/api/internal/payment-review",{cache:"no-store"}),j=await r.json();if(!r.ok)throw Error(j.error||"Could not load payment review.");setHolds(j.holds);setReady(true)}catch(e){setError(e instanceof Error?e.message:"Unable to load payment review.")}}
 useEffect(()=>{void refresh()},[]);
 async function decide(h:Hold,decision:string){
  setBusy(true);setError("");setMessage("");
  try{const r=await fetch("/api/internal/payment-review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:h.user_id,heldAt:h.held_at,eventIds:h.events.map(e=>e.stripe_event_id),decision,notes:notes[h.user_id],confirm:confirm[h.user_id]})}),j=await r.json();if(!r.ok)throw Error(j.error||"Unable to record decision.");setMessage(j.status==="ACCESS_RESTORED"?"Verified dispute resolved. Access restored.":"Review decision recorded. Account remains suspended.");setNotes(v=>({...v,[h.user_id]:""}));setConfirm(v=>({...v,[h.user_id]:false}));await refresh()}
  catch(e){setError(e instanceof Error?e.message:"Unable to record payment review.")}
  finally{setBusy(false)}
 }
 return <section>{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{!ready?<p>Loading review cases…</p>:holds.length===0?<p>No active payment review holds.</p>:holds.map(h=><article className="feature" key={h.user_id}>
  <p className="eyebrow dark">{h.reason.replaceAll("_"," ")} · ACCOUNT HELD</p><h2>Account review</h2><p>Customer ID: {h.user_id}</p><p>Held: {new Date(h.held_at).toLocaleString()}</p><p>Verified Stripe payment: {h.stripe_payment_intent_id}</p>
  <details><summary>Signed reversal events ({h.events.length})</summary>{h.events.map(e=><p key={e.stripe_event_id}>{e.reason.replaceAll("_"," ")} · {e.stripe_object_id} · {new Date(e.received_at).toLocaleString()}</p>)}</details>
  {h.history.length>0&&<details><summary>Previous review decisions</summary>{h.history.map((a,i)=><p key={i}>{a.decision.replaceAll("_"," ")} · {new Date(a.reviewed_at).toLocaleString()} — {a.notes}</p>)}</details>}
  <p><label>Review notes (required)<textarea rows={5} maxLength={2000} style={{display:"block",width:"100%",font:"inherit"}} value={notes[h.user_id]||""} onChange={e=>setNotes(v=>({...v,[h.user_id]:e.target.value}))}/></label></p>
  <p><label><input type="checkbox" checked={Boolean(confirm[h.user_id])} onChange={e=>setConfirm(v=>({...v,[h.user_id]:e.target.checked}))}/> I reviewed this case and confirm the documented decision.</label></p>
  <div className="dash-actions"><button className="button dark-button" disabled={busy||!confirm[h.user_id]||(notes[h.user_id]||"").trim().length<10} onClick={()=>decide(h,"CONFIRM_HOLD")}>Record review · keep hold</button>
  {h.mayCheckRestoration&&<button className="button outline-button" disabled={busy||!confirm[h.user_id]||(notes[h.user_id]||"").trim().length<10} onClick={()=>decide(h,"RESTORE_VERIFIED_DISPUTE")}>Verify won dispute &amp; restore access</button>}</div>
  {!h.mayCheckRestoration&&<p>Restoration is unavailable for this case. Preserve saved work and continue the customer-service review.</p>}
 </article>)}<button className="button text-button" disabled={busy} onClick={()=>{setError("");void refresh()}}>Refresh cases</button></section>
}
