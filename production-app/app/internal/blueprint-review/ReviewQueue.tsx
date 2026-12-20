"use client";
import {useEffect,useState} from "react";
type Report={id:string;user_id:string;tier:string;status:string;checksum:string;requested_at:string;approved_at:string|null};
export default function ReviewQueue(){
 const [reports,setReports]=useState<Report[]>([]),[role,setRole]=useState(""),[notes,setNotes]=useState<Record<string,string>>({}),[confirm,setConfirm]=useState<Record<string,boolean>>({}),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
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
   const body=approve?{approve:true,checksum:report.checksum,notes:notes[report.id]}:{release:true,checksum:report.checksum};
   const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),j=await r.json();
   if(!r.ok)throw Error(j.error||"Unable to update report.");
   setConfirm(old=>({...old,[report.id]:false}));
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to update report.")}
  finally{setBusy(false)}
 }
 return <div>{error&&<p role="alert">{error}</p>}{!loaded?<p>Loading review queue…</p>:!reports.length?<p>No Blueprint reports awaiting review or release.</p>:reports.map(report=><article className="feature" key={report.id}>
  <p className="eyebrow dark">{report.status.replaceAll("_"," ")} · {report.tier.replaceAll("_"," ")}</p>
  <p>Report ID: {report.id}</p><p>Requested: {new Date(report.requested_at).toLocaleString()}</p>
  <a className="button dark-button" href={"/api/internal/reports/"+report.id+"/render"}>Download exact review PDF</a>
  {report.status==="PENDING_REVIEW"&&<><p><label>Quality review notes (required)<textarea rows={5} maxLength={2000} style={{display:"block",width:"100%",font:"inherit"}} value={notes[report.id]||""} onChange={e=>setNotes(old=>({...old,[report.id]:e.target.value}))}/></label></p><p><label><input type="checkbox" checked={Boolean(confirm[report.id])} onChange={e=>setConfirm(old=>({...old,[report.id]:e.target.checked}))}/> I reviewed the exact PDF, verified the evidence and confirmed it is ready for release.</label></p><button type="button" className="button dark-button" disabled={busy||!confirm[report.id]||(notes[report.id]||"").trim().length<10} onClick={()=>act(report)}>Approve reviewed PDF</button></>}
  {report.status==="APPROVED"&&role==="admin"&&<><p><label><input type="checkbox" checked={Boolean(confirm[report.id])} onChange={e=>setConfirm(old=>({...old,[report.id]:e.target.checked}))}/> Release this approved version to its verified customer.</label></p><button type="button" className="button dark-button" disabled={busy||!confirm[report.id]} onClick={()=>act(report)}>Release approved Blueprint</button></>}
 </article>)}<button type="button" className="button text-button" disabled={busy} onClick={()=>{setError("");void load()}}>Refresh review queue</button></div>
}
