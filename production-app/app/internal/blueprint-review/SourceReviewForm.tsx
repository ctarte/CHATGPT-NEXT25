"use client";
import {useState} from "react";
type Source={opportunity:string;lens:string;scope:string;label:string;url:string};
type Draft={sourceIndex:number;sourceDate:string;observation:string;implication:string;limitation:string;nextAction:string;attested:boolean};
const blank=():Draft=>({sourceIndex:-1,sourceDate:"",observation:"",implication:"",limitation:"",nextAction:"",attested:false});
const fields=[["observation","What did the source actually establish?"],["implication","What does it mean for this customer?"],["limitation","What does it not establish? What could contradict it?"],["nextAction","What specific next action would verify the opportunity?"]] as const;
export default function SourceReviewForm({id,checksum,onReviewed}:{id:string;checksum:string;onReviewed:()=>void}){
 const [sources,setSources]=useState<Source[]>([]),[drafts,setDrafts]=useState<Draft[]>([blank()]),[opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const path="/api/internal/reports/"+id+"/source-review";
 async function open(){
  setBusy(true);setError("");
  try{const r=await fetch(path,{cache:"no-store"}),j=await r.json();if(!r.ok||j.checksum!==checksum)throw Error(j.error||"The draft changed.");setSources(j.sources);setOpened(true)}
  catch(e){setError(e instanceof Error?e.message:"Unable to load sources.")}finally{setBusy(false)}
 }
 function patch(i:number,change:Partial<Draft>){setDrafts(old=>old.map((d,k)=>i===k?{...d,...change}:d))}
 async function save(){
  setBusy(true);setError("");
  try{const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({checksum,findings:drafts})}),j=await r.json();if(!r.ok)throw Error(j.error||"Unable to create reviewed version.");onReviewed()}
  catch(e){setError(e instanceof Error?e.message:"Unable to create reviewed version.")}finally{setBusy(false)}
 }
 const valid=drafts.every(d=>d.sourceIndex>=0&&d.sourceDate&&d.attested&&fields.every(([k])=>d[k].trim().length>=15))&&new Set(drafts.map(d=>sources[d.sourceIndex]?.url)).size===drafts.length;
 return <section style={{margin:"18px 0"}}><h3>Source-checked Opportunity Intelligence</h3><p>Open the exact source document. Write a concise finding in your own words, explain its relevance to the customer's saved priorities, record what remains uncertain, and identify the next practical verification step. Do not infer income, accessibility or demand from a headline.</p>
 {error&&<p role="alert">{error}</p>}
 {!opened?<button type="button" className="button dark-button" disabled={busy} onClick={open}>Review source findings</button>:<>
 {drafts.map((d,i)=><fieldset key={i} disabled={busy} style={{padding:"16px",margin:"16px 0",minWidth:0}}><legend>Finding {i+1}</legend>
 <label>Source from this draft<select style={{display:"block",width:"100%",font:"inherit"}} value={d.sourceIndex} onChange={e=>patch(i,{...blank(),sourceIndex:Number(e.target.value)})}><option value={-1}>Choose a source</option>{sources.map((s,k)=><option key={k} value={k}>{s.opportunity} · {s.lens} · {s.label}</option>)}</select></label>
 {sources[d.sourceIndex]&&<p><a href={sources[d.sourceIndex].url} target="_blank" rel="noopener noreferrer">Open exact source page</a></p>}
 <p><label>Document date (YYYY-MM-DD, or UNKNOWN)<input style={{display:"block",font:"inherit",width:"100%"}} maxLength={10} value={d.sourceDate} onChange={e=>patch(i,{sourceDate:e.target.value})}/></label></p>
 {fields.map(([k,label])=><p key={k}><label>{label}<textarea rows={3} maxLength={500} style={{display:"block",width:"100%",font:"inherit"}} value={d[k]} onChange={e=>patch(i,{[k]:e.target.value})}/></label></p>)}
 <p><label><input type="checkbox" checked={d.attested} onChange={e=>patch(i,{attested:e.target.checked})}/> I checked the actual document, not merely its search excerpt.</label></p>
 {drafts.length>1&&<button type="button" className="button text-button" onClick={()=>setDrafts(old=>old.filter((_,k)=>i!==k))}>Remove finding</button>}
 </fieldset>)}
 <p><button type="button" className="button text-button" disabled={busy||drafts.length>=8} onClick={()=>setDrafts(old=>[...old,blank()])}>Add another distinct source</button></p>
 <p>The original draft is retained. A new private PDF must still pass quality review before it can be released.</p>
 <button type="button" className="button dark-button" disabled={busy||!valid} onClick={save}>Create source-reviewed PDF</button>
 </>}</section>;
}
