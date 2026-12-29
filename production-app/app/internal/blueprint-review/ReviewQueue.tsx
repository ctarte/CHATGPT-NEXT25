"use client";
import {useEffect,useState} from "react";
import SourceReviewForm from "./SourceReviewForm";
type Checks={document:boolean;personalization:boolean;limitations:boolean;sources:boolean};
const blankChecks:Checks={document:false,personalization:false,limitations:false,sources:false};
const checksFor=(tier:string):Array<{key:keyof Checks;label:string}>=>[
 {key:"document",label:"I inspected the exact PDF for completeness, readable layout and correct customer identity."},
 {key:"personalization",label:"I checked the customer’s saved priorities, directions and experiment; the action plan is specific and actionable."},
 {key:"limitations",label:"I checked that uncertainty, feasibility and financial projections are not overstated."},
 ...(tier==="OPPORTUNITY_INTELLIGENCE"?[{key:"sources" as const,label:"I opened the material source pages and checked the claim, date, applicability and independence. Unverified findings remain explicitly unresolved."}]:[])
];
type Report={id:string;user_id:string;tier:string;status:string;checksum:string;requested_at:string;approved_at:string|null;renderer_version:string;supersedes_id:string|null};
export default function ReviewQueue(){
 const [reports,setReports]=useState<Report[]>([]),[role,setRole]=useState(""),[notes,setNotes]=useState<Record<string,string>>({}),[confirm,setConfirm]=useState<Record<string,boolean>>({}),[checks,setChecks]=useState<Record<string,Checks>>({}),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 async function load(){
  try{const r=await fetch("/api/internal/studio/queue",{cache:"no-store"});if(!r.ok)throw Error("Unable to load review queue.");const j=await r.json();setReports(j.reports);setRole(j.role);setLoaded(true)}
  catch(e){setError(e instanceof Error?e.message:"Unable to load review queue.")}
 }
 useEffect(()=>{void load()},[]);
 async function act(report:Report){
  setBusy(true);setError("");
  try{
   const approve=report.status==="PENDING_REVIEW";
   const path=approve?"/api/internal/qa/"+report.id:"/api/internal/ops/blueprints/"+report.id+"/release";
   const body=approve?{approve:true,checksum:report.checksum,notes:notes[report.id],qualityChecks:checks[report.id]}:{release:true,checksum:report.checksum};
   const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),j=await r.json();
   if(!r.ok)throw Error(j.error||"Unable to update report.");
   setConfirm(old=>({...old,[report.id]:false}));setChecks(old=>({...old,[report.id]:blankChecks}));
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to update report.")}
  finally{setBusy(false)}
 }
 return <div>{error&&<p role="alert">{error}</p>}{!loaded?<p>Loading review queue…</p>:!reports.length?<p>No Blueprint reports awaiting review or release.</p>:reports.map(report=><article className="feature" key={report.id}>
  <p className="eyebrow dark">{report.status.replaceAll("_"," ")} · {report.tier.replaceAll("_"," ")}</p>
  <p>Report ID: {report.id}</p><p>Requested: {new Date(report.requested_at).toLocaleString()}</p>
  <a className="button dark-button" href={"/api/internal/reports/"+report.id+"/render"}>Download exact review PDF</a>
  {report.status==="PENDING_REVIEW"&&report.tier==="OPPORTUNITY_INTELLIGENCE"&&report.renderer_version==="dbd-discovery-pdf-v7"&&<SourceReviewForm id={report.id} checksum={report.checksum} onReviewed={()=>{void load()}}/>}
  {report.status==="PENDING_REVIEW"&&!(report.tier==="OPPORTUNITY_INTELLIGENCE"&&report.renderer_version==="dbd-discovery-pdf-v7")&&<><p><label>Quality review notes (required)<textarea rows={5} maxLength={1700} style={{display:"block",width:"100%",font:"inherit"}} value={notes[report.id]||""} onChange={e=>setNotes(old=>({...old,[report.id]:e.target.value}))}/></label></p><p>{report.tier==="OPPORTUNITY_INTELLIGENCE"?"Record the strongest verified observation, source and date, relevant limits or counter-evidence, and what remains unresolved. Do not approve a report that is commercially misleading.":"Record the specific personalization and practical action steps you verified."}</p><fieldset style={{border:0,padding:0,margin:"16px 0"}}><legend>Confirm each release criterion</legend>{checksFor(report.tier).map(c=><p key={c.key}><label><input type="checkbox" checked={Boolean(checks[report.id]?.[c.key])} onChange={e=>setChecks(old=>({...old,[report.id]:{...blankChecks,...old[report.id],[c.key]:e.target.checked}}))}/> {c.label}</label></p>)}</fieldset><button type="button" className="button dark-button" disabled={busy||!checksFor(report.tier).every(c=>checks[report.id]?.[c.key]===true)||(notes[report.id]||"").trim().length<10} onClick={()=>act(report)}>Approve reviewed PDF</button></>}
  {report.status==="APPROVED"&&role==="admin"&&<><p><label><input type="checkbox" checked={Boolean(confirm[report.id])} onChange={e=>setConfirm(old=>({...old,[report.id]:e.target.checked}))}/> Release this approved version to its verified customer.</label></p><button type="button" className="button dark-button" disabled={busy||!confirm[report.id]} onClick={()=>act(report)}>Release approved Blueprint</button></>}
 </article>)}<button type="button" className="button text-button" disabled={busy} onClick={()=>{setError("");void load()}}>Refresh review queue</button></div>
}
