import "server-only";
import {PDFDocument,PDFString,StandardFonts,rgb,type PDFFont,type PDFPage} from "pdf-lib";
import {possibilityUniverse} from "@/lib/discovery/possibilities";
import {keptFieldTitles} from "@/lib/discovery/fieldActions";
import {researchDisplayText} from "@/lib/discovery/researchDisplayText";
import {renderEditorialPDF} from "./editorial-pdf";
import {publisherIdentity} from "@/lib/discovery/researchEvidencePolicy";
import type {DiscoveryRecord} from "@/lib/discovery/record";

export const RENDERER_VERSION="dbd-discovery-pdf-v7";
export const REVIEWED_RENDERER_VERSION="dbd-discovery-pdf-v7-reviewed";
export type DeliveryTier="DISCOVERY"|"OPPORTUNITY_INTELLIGENCE";
type Chapter={title:string;paragraphs:string[]};
export type ReviewSource={opportunity:string;lens:string;scope:string;label:string;url:string};
export type ReportContent={name:string;tier:DeliveryTier;chapters:Chapter[];reviewSources?:ReviewSource[];layoutVersion?:"editorial-v1";opportunityTitles?:string[]};
const text=(value:unknown):string=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim():"";
const texts=(value:unknown):string[]=>Array.isArray(value)?value.map(text).filter(Boolean):[];
const values=(value:unknown):unknown[]=>value&&typeof value==="object"&&!Array.isArray(value)?Object.values(value):[];
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const unique=(items:string[])=>[...new Set(items.filter(Boolean))];
function selectedSources(value:unknown){
 const sources=Array.isArray(value)?value.map(object):[];
 const distinct=new Set<string>(),selected:Record<string,unknown>[]=[];
 const ranked=[...sources.filter(s=>s.supports==="SUPPORTS"||s.supports==="CHALLENGES"),...sources.filter(s=>s.supports==="CONTEXT"&&["PRIMARY","AUTHORITATIVE","INDUSTRY"].includes(text(s.authority))),...sources.filter(s=>s.supports==="CONTEXT")];
 for(const s of ranked){
  let url:URL;try{url=new URL(text(s.url));if(!["https:","http:"].includes(url.protocol)||url.username||url.password)continue}catch{continue}
  const publisher=publisherIdentity(url.href);if(distinct.has(publisher))continue;
  distinct.add(publisher);selected.push({...s,url:url.href});if(selected.length===5)break;
 }
 return {selected,total:sources.length};
}
const dateOnly=(value:unknown)=>{const s=text(value);return /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(s)?s.slice(0,10):""};
function researchLens(item:Record<string,unknown>){
 const {selected,total}=selectedSources(item.sources);
 return [(text(item.scope)&&text(item.scope)!=="SHARED"?text(item.scope)+" · ":"")+text(item.lens)+" · "+text(item.status)+": "+researchDisplayText(item.finding||item.question),
  text(item.uncertainty)?"Uncertainty: "+researchDisplayText(item.uncertainty):"",
  text(item.nextVerification)?"Verify next: "+researchDisplayText(item.nextVerification):"",
  ...selected.map(s=>"Source ("+(s.supports==="CONTEXT"?"context only":s.supports==="CHALLENGES"?"candidate caution":"candidate signal")+"): "+researchDisplayText(s.label)+" · "+text(s.url)+(dateOnly(s.publishedAt)?" · Search date signal (not verified): "+dateOnly(s.publishedAt):" · Publication date not established")+(dateOnly(s.checkedAt)?" · Retrieved: "+dateOnly(s.checkedAt):"")),
  total>selected.length?(total-selected.length)+" additional retrieved candidates are retained in the saved dossier. Retrieved links and context are not independent proof.":""
 ].filter(Boolean);
}

export function compileDiscoveryReport(record:DiscoveryRecord,name:string,tier:DeliveryTier):{report:ReportContent|null;reason?:string}{
 const signals=texts(record.wantMore),avoid=texts(record.wantLess);
 const field=keptFieldTitles(record).map(text).filter(Boolean);
 const experiments=(Array.isArray(record.experiments)?record.experiments:[]).map(object).filter(e=>text(e.possibility)&&text(e.test));
 if(!signals.length||!avoid.length||!Object.keys(object(record.reactions)).length||!field.length||!experiments.length)
  return {report:null,reason:"Complete your preferences, reactions, a direction worth exploring and a practical experiment."};
 const knowledge=unique(values(record.knowledge).map(text));
 const dossiers=object(record.evidenceDossiers),decisions=object(record.decisionBriefs);
 const research=field.filter(t=>Array.isArray(object(dossiers[t]).items)&&
  (object(dossiers[t]).items as unknown[]).some(i=>Array.isArray(object(i).sources)&&(object(i).sources as unknown[]).length>0)&&text(object(decisions[t]).nextStep));
 if(tier==="OPPORTUNITY_INTELLIGENCE"&&!research.length)
  return {report:null,reason:"Investigate at least one direction through Opportunity Intelligence and save the decision brief before requesting the final PDF."};
 const firstExperiment=experiments[0];
 const firstDossier=object(dossiers[text(firstExperiment.possibility)]);
 const priorityCheck=(Array.isArray(firstDossier.items)?firstDossier.items:[]).map(object).find(i=>i.lens!=="TEST"&&i.status!=="SUPPORTED"&&text(i.nextVerification));
 const sections:Chapter[]=[
 {title:"Your Discovery summary",paragraphs:[
  "Your stated priorities: "+signals.join(" · ")+".",
  "Conditions you prefer not to recreate: "+avoid.join(" · ")+".",
  "Directions you kept in view: "+field.join(" · ")+".",
  "The strongest next step is to test a direction in a controlled way: "+text(firstExperiment.test)+".",
  "These are signals from your saved Discovery, not a job placement, personality diagnosis or guarantee of business success."]},
 {title:"What we discovered",paragraphs:[text(record.startingPoint)? "Your starting point: "+text(record.startingPoint):"",...signals.map(t=>"You want more of: "+t),...avoid.map(t=>"You want less of: "+t)].filter(Boolean)},
 {title:"Your emerging profile and experience",paragraphs:knowledge.length?knowledge.map(t=>"In your own words: "+t):["No additional experience reflections were saved. The report does not infer expertise or credentials you have not identified."]},
 {title:"Possibilities worth exploring",paragraphs:field.flatMap(title=>{
  const p=possibilityUniverse.find(x=>x.title===title);
  return p?[title,p.desc,"What you would do: "+p.activities,"Who might need this: "+p.audience,"Possible income model (not a forecast): "+p.incomeModel,"Entry considerations: "+p.entry,"What to watch: "+p.watch,"Suggested starting experiment (optional): "+p.experiment]:[title,"A direction you identified. The practical activities, market, requirements and economics still need investigation."];
 })},
 {title:"The unexpected",paragraphs:field.filter(t=>possibilityUniverse.find(p=>p.title===t)?.lane==="SURPRISE ME").length?field.filter(t=>possibilityUniverse.find(p=>p.title===t)?.lane==="SURPRISE ME"):["No deliberately unexpected direction was retained. This is not a verdict on your potential."]},
 {title:"Questions still worth answering",paragraphs:[...unique(values(record.rejectionReasons).flatMap(texts)).map(t=>"What would resolve this concern, or confirm that it should remain a condition to avoid? "+t),"What evidence would show a direction has genuine demand, workable economics and a fit with your preferred conditions? Do not assume these are proven."]},
 {title:"Experiments",paragraphs:experiments.flatMap(e=>[text(e.possibility), "Test: "+text(e.test), ...texts(e.learning).map(t=>"What you want to learn: "+t),text(e.time)?"Time frame: "+text(e.time):"",text(e.status)?"Recorded status: "+text(e.status):""].filter(Boolean))}
 ];
 if(tier==="OPPORTUNITY_INTELLIGENCE"){
  sections.push({title:"Opportunity Intelligence and decision briefs",paragraphs:research.flatMap(t=>{
   const d=object(decisions[t]), items=object(dossiers[t]).items as unknown[];
   return [t,"Current assessment: "+researchDisplayText(d.status),researchDisplayText(d.thesis),
    ...texts(d.encouraging).map(x=>"Encouraging evidence: "+researchDisplayText(x)),
    ...texts(d.needsProof).map(x=>"Still needs proof: "+researchDisplayText(x)),
    ...texts(d.changeOurMind).map(x=>"What could change our mind: "+researchDisplayText(x)),
    "Next step: "+researchDisplayText(d.nextStep),
    "Evidence at a glance: "+items.map(object).filter(i=>i.lens!=="TEST"&&i.status==="SUPPORTED").length+" of "+items.map(object).filter(i=>i.lens!=="TEST").length+" market and feasibility questions have corroborating candidate evidence. The remaining questions require verification or contain cautionary evidence.",
    "Treat this assessment as direction-setting, not a definitive recommendation. Full research findings, source notes and verification steps appear in the appendix."].filter(Boolean)
  })});
 }
 sections.push({title:"Your next 90 days",paragraphs:[
 "Days 1–30 | Learn: explore "+text(firstExperiment.possibility)+" and carry out your proposed test: "+text(firstExperiment.test)+(text(firstExperiment.time)?" (your planned time frame: "+text(firstExperiment.time)+")":"")+". Record actual responses and what you learned. Keep the commitment small.",
 "Days 31–60 | Verify: compare the response with the conditions you want: "+signals.join(" · ") + ". Watch for the conditions you want to avoid: "+avoid.join(" · ")+". Speak with relevant people and check costs, requirements and real demand before committing more.",
 ...(tier==="OPPORTUNITY_INTELLIGENCE"&&research.includes(text(firstExperiment.possibility))&&priorityCheck?["Priority research check: "+researchDisplayText(priorityCheck.nextVerification)]:[]),
 "Days 61–90 | Decide: expand a controlled experiment only if real responses and verified evidence warrant it; revise the direction if a concern can be tested; pause or return to Discovery if the evidence contradicts your priorities or essential requirements. No response or an unfinished test is not proof of demand.",
 "Your personal Think Tank. Discover what’s next for you."]});
 if(tier==="OPPORTUNITY_INTELLIGENCE")sections.push({title:"Research evidence and sources",paragraphs:[
  "This appendix records the candidate evidence behind your decision brief. Search excerpts and date signals are not full-source verification. Source titles are clickable; publisher and title identify the source in print. Source pages, dates and applicability must be checked during review. Context alone is not independent proof. No evidence guarantees demand, earnings, credentials or a successful outcome.",
  ...research.flatMap(t=>[t,...(object(dossiers[t]).items as unknown[]).map(object).flatMap(researchLens)])]});
 const reviewSources:ReviewSource[]=tier==="OPPORTUNITY_INTELLIGENCE"?research.flatMap(t=>(object(dossiers[t]).items as unknown[]).map(object).flatMap(i=>selectedSources(i.sources).selected.map(s=>({opportunity:t,lens:text(i.lens),scope:text(i.scope),label:researchDisplayText(s.label),url:text(s.url)})))):[];
 if(tier==="OPPORTUNITY_INTELLIGENCE"&&!reviewSources.length)return {report:null,reason:"No usable source links are available. Investigate a direction with source evidence before requesting review."};
 return {report:{name:text(name)||"Your personal Discovery",tier,chapters:sections,layoutVersion:"editorial-v1",opportunityTitles:field,...(tier==="OPPORTUNITY_INTELLIGENCE"?{reviewSources}:{})}};
}

export async function renderDiscoveryPDF(report:ReportContent){
 // The presentation revision is part of the frozen report checksum. Existing
 // drafts keep their earlier layout and released bytes remain immutable.
 if(report.layoutVersion==="editorial-v1")return renderEditorialPDF(report);
 const doc=await PDFDocument.create();
 doc.setTitle("Your Personalized Blueprint | Discovered by Design");
 doc.setAuthor("Discovered by Design");doc.setSubject("Private personalized Discovery report");
 const serif=await doc.embedFont(StandardFonts.TimesRoman),sans=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const navy=rgb(.031,.137,.227),gold=rgb(.655,.478,.184),ink=rgb(.08,.18,.26);
 const W=612,H=792,M=52,WIDTH=W-M*2;
 let page:PDFPage=doc.addPage([W,H]),y=H-M;
 function header(){
  page.drawText("DISCOVERED BY DESIGN™",{x:M,y:H-36,font:bold,size:11,color:navy});
  page.drawLine({start:{x:M,y:H-43},end:{x:W-M,y:H-43},thickness:1,color:gold});
  y=H-70;
 }
 header();
 function nextPage(){page=doc.addPage([W,H]);header()}
 function wrap(value:string,font:PDFFont,size:number){
  value=researchDisplayText(value);
  const lines:string[]=[];let line="";
  // Width is measured before drawing; long tokens (including source URLs)
  // break at character boundaries, not beyond the page margin.
  for(const word of value.split(/\s+/)){
   if(!word)continue;
   if(font.widthOfTextAtSize(word,size)>WIDTH){
    if(line){lines.push(line);line=""}
    let token="";
    for(const c of word){if(token&&font.widthOfTextAtSize(token+c,size)>WIDTH){lines.push(token);token=""}token+=c}
    line=token;continue;
   }
   const proposed=line?line+" "+word:word;
   if(font.widthOfTextAtSize(proposed,size)>WIDTH){lines.push(line);line=word}else line=proposed;
  }
  if(line)lines.push(line);return lines;
 }
 function ensureSpace(height:number){if(height<=640&&y-height<70)nextPage()}
 function block(value:string,font:PDFFont,size:number,leading:number,color=ink,gap=8,url?:string){
  const lines=wrap(value,font,size);ensureSpace(lines.length*leading+gap);
  for(const line of lines){
   if(y<70)nextPage();
   page.drawText(line,{x:M,y,font,size,color});
   if(url){
    const width=font.widthOfTextAtSize(line,size);
    const annot=doc.context.obj({Type:"Annot",Subtype:"Link",Rect:[M,y-3,M+width,y+size],Border:[0,0,0],A:{S:"URI",URI:PDFString.of(url)}});
    page.node.addAnnot(doc.context.register(annot));
   }
   y-=leading;
  }
  y-=gap;
 }
 function sourceParagraph(paragraph:string){
  const match=paragraph.match(/^(Source \([^)]+\): .+?) · (https?:\/\/\S+)( · (?:Search date signal|Publication date not established|Reviewed source date|Document date not established).*)$/);
  if(!match)return false;
  let url:URL;try{url=new URL(match[2]);if(!["http:","https:"].includes(url.protocol)||url.username||url.password)return false}catch{return false}
  const meta=publisherIdentity(url.href)+match[3];
  ensureSpace(wrap(match[1],bold,10.5).length*14+wrap(meta,sans,10).length*13+13);
  block(match[1],bold,10.5,14,navy,2,url.href);
  block(meta,sans,10,13,ink,8);
  return true;
 }
 block("Your Personalized Blueprint",serif,32,37,navy,7);
 block(report.name,serif,22,26,navy,6);
 block(report.tier==="DISCOVERY"?"Discovery":"Discovery + Opportunity Intelligence",bold,12,16,gold,12);
 block("CONFIDENTIAL · For the customer’s personal review",sans,11,16,ink,18);
 for(const [i,chapter] of report.chapters.entries()){
  if(y<155||chapter.title==="Research evidence and sources"||chapter.title==="Your next 90 days"||chapter.title==="Source-checked findings and what they mean for you")nextPage();
  block(String(i+1).padStart(2,"0")+"  "+chapter.title,serif,19,23,navy,9);
  for(const [paragraphIndex,paragraph] of chapter.paragraphs.entries()){
   if(chapter.title==="Source-checked findings and what they mean for you"&&paragraph.startsWith("Reviewed finding: ")){
    // A typical reviewed finding should remain a coherent unit. Long findings
    // can still paginate naturally rather than overflowing the page.
    const group=chapter.paragraphs.slice(paragraphIndex,paragraphIndex+6);
    const height=group.reduce((total,p,i)=>total+wrap(p,i===0?bold:sans,11.5).length*16+11,16);
    ensureSpace(height);
    block(paragraph.slice("Reviewed finding: ".length),bold,12,17,navy,9);continue;
   }
   // Keep the existing navy/gold typography; use clear phase headings and
   // distinct evidence labels without changing approved report content.
   const phase=paragraph.match(/^(Days (?:1–30|31–60|61–90) \| (?:Learn|Verify|Decide)): (.*)$/);
   if(phase){
    const body=phase[2].charAt(0).toUpperCase()+phase[2].slice(1);
    ensureSpace(wrap(body,sans,12).length*18+55);
    page.drawLine({start:{x:M,y:y+4},end:{x:W-M,y:y+4},thickness:.6,color:gold});
    y-=12;block(phase[1],bold,14,20,navy,5);block(body,sans,12,18,ink,24)
   }else if((chapter.title==="Research evidence and sources"||chapter.title==="Source-checked findings and what they mean for you")&&sourceParagraph(paragraph)){}
   else if(chapter.title==="Research evidence and sources"&&/^(?:(?:BUSINESS|CAREER) · )?[A-Z_]+ · (?:UNRESOLVED|SUPPORTED|MIXED|CONTRADICTED):/.test(paragraph)){
    ensureSpace(wrap(paragraph,bold,11.5).length*16+55);block(paragraph,bold,11.5,16,navy,8)
   }else block(paragraph,sans,11.5,16,ink,7);
  }
  y-=12;
 }
 const pages=doc.getPages();
 if(pages.length>100)throw new Error("REPORT_TOO_LONG");
 pages.forEach((p,i)=>{
  p.drawLine({start:{x:M,y:48},end:{x:W-M,y:48},thickness:.5,color:gold});
  p.drawText("Private and confidential",{x:M,y:31,font:sans,size:9,color:ink});
  p.drawText(String(i+1)+" / "+String(pages.length),{x:W-M-42,y:31,font:sans,size:9,color:ink});
 });
 return doc.save();
}
