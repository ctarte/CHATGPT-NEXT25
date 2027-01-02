import {PDFDocument,PDFString,StandardFonts,rgb,type PDFFont,type PDFPage,type RGB} from "pdf-lib";
import {researchDisplayText} from "@/lib/discovery/researchDisplayText";
import {publisherIdentity} from "@/lib/discovery/researchEvidencePolicy";
import type {ReportContent} from "./discovery-pdf";

/**
 * A versioned presentation layer only. The frozen content, sources, eligibility,
 * approval and release rules are owned by the existing Blueprint workflow.
 */
export async function renderEditorialPDF(report:ReportContent){
 const doc=await PDFDocument.create();
 doc.setTitle("Your Personalized Blueprint | Discovered by Design");
 doc.setAuthor("Discovered by Design");doc.setSubject("Private personalized Discovery report");
 const serif=await doc.embedFont(StandardFonts.TimesRoman),sans=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const navy=rgb(.031,.137,.227),gold=rgb(.51,.35,.12),ink=rgb(.10,.18,.24),muted=rgb(.29,.36,.41),white=rgb(1,1,1);
 const cream=rgb(.976,.958,.916),ice=rgb(.937,.961,.973),line=rgb(.82,.85,.86),paleGold=rgb(.86,.74,.50);
 const W=612,H=792,M=48,WIDTH=W-2*M,TOP=720,BOTTOM=64,MAX=TOP-BOTTOM;
 const tier=report.tier==="DISCOVERY"?"Discovery":"Discovery + Opportunity Intelligence";
 let page!:PDFPage; // initialized by newPage() before any drawing
 let y=TOP,running="";
 const chapterPages=new Map<string,number>();
 let contentsSlot:{page:PDFPage;top:number}|undefined;

 type Spec={value:string;font:PDFFont;size:number;leading:number;color:RGB;gap:number;url?:string};
 const body=(value:string,gap=9):Spec=>({value,font:sans,size:12.5,leading:18,color:ink,gap});
 const label=(value:string,gap=4):Spec=>({value,font:bold,size:11.5,leading:15.5,color:navy,gap});
 const heading=(value:string,gap=7):Spec=>({value,font:serif,size:18.5,leading:23,color:navy,gap});
 const note=(value:string,gap=8):Spec=>({value,font:sans,size:11.25,leading:16,color:muted,gap});
 function wrap(value:string,font:PDFFont,size:number,width:number){
  const lines:string[]=[];let current="";
  for(const word of researchDisplayText(value).split(/\s+/)){
   if(!word)continue;
   if(font.widthOfTextAtSize(word,size)>width){
    if(current){lines.push(current);current=""}
    let part="";
    for(const c of word){if(part&&font.widthOfTextAtSize(part+c,size)>width){lines.push(part);part=""}part+=c}
    current=part;continue;
   }
   const proposed=current?current+" "+word:word;
   if(font.widthOfTextAtSize(proposed,size)>width){lines.push(current);current=word}else current=proposed;
  }
  if(current)lines.push(current);return lines;
 }
 function drawRule(at:number,color=line,thickness=.65){page.drawLine({start:{x:M,y:at},end:{x:W-M,y:at},color,thickness})}
 function newPage(continued=false){
  page=doc.addPage([W,H]);
  page.drawRectangle({x:0,y:H-7,width:W,height:7,color:navy});
  page.drawText("DISCOVERED BY DESIGN™",{x:M,y:H-34,font:bold,size:10.5,color:navy});
  const tag=tier.toUpperCase();page.drawText(tag,{x:W-M-bold.widthOfTextAtSize(tag,8.2),y:H-33,font:bold,size:8.2,color:muted});
  drawRule(H-45,paleGold,1);y=TOP;
  if(continued&&running){
   const text=researchDisplayText(running+" · continued");
   for(const row of wrap(text,bold,10.5,WIDTH)){page.drawText(row,{x:M,y,font:bold,size:10.5,color:muted});y-=14}
   y-=10;
  }
 }
 function fit(height:number){if(height<=MAX-26&&y-height<BOTTOM)newPage(true)}
 const heightOf=(s:Spec,width:number)=>wrap(s.value,s.font,s.size,width).length*s.leading+s.gap;
 const measure=(specs:Spec[],width=WIDTH)=>specs.reduce((h,s)=>h+heightOf(s,width),0);
 function draw(s:Spec,x=M,width=WIDTH){
  const rows=wrap(s.value,s.font,s.size,width);
  if(!rows.length)return;
  fit(rows.length*s.leading+s.gap);
  for(const row of rows){
   if(y-s.leading<BOTTOM)newPage(true);
   const baseline=y-s.size;
   page.drawText(row,{x,y:baseline,font:s.font,size:s.size,color:s.color});
   if(s.url){
    const w=s.font.widthOfTextAtSize(row,s.size);
    if(w>0){
     const annot=doc.context.obj({Type:"Annot",Subtype:"Link",Rect:[x,baseline-2,x+w,baseline+s.size+2],Border:[0,0,0],A:{S:"URI",URI:PDFString.of(s.url)}});
     page.node.addAnnot(doc.context.register(annot));
    }
   }
   y-=s.leading;
  }
  y-=s.gap;
 }
 function flow(specs:Spec[],x=M,width=WIDTH){
  const nonempty=specs.filter(s=>Boolean(researchDisplayText(s.value)));
  for(let i=0;i<nonempty.length;i++){
   const s=nonempty[i],next=nonempty[i+1];
   // A label or heading must never be left alone at the foot of a page.
   if(next&&(s.font===bold||s.font===serif)&&!s.url)fit(heightOf(s,width)+Math.min(heightOf(next,width),next.leading*2+next.gap));
   draw(s,x,width);
  }
 }
 function panel(specs:Spec[],fill:RGB=ice,accent:RGB=navy,pad=15,gap=13){
  const nonempty=specs.filter(s=>Boolean(researchDisplayText(s.value))),width=WIDTH-2*pad;
  const height=measure(nonempty,width)+pad*2;
  // Ordinary cards stay together. Oversized customer text flows naturally and
  // remains complete rather than shrinking fonts, clipping, or adding blank pages.
  if(height+gap<=MAX-30){
   fit(height+gap);
   page.drawRectangle({x:M,y:y-height,width:WIDTH,height,color:fill});
   page.drawRectangle({x:M,y:y-height,width:3,height,color:accent});
   y-=pad;flow(nonempty,M+pad,width);y-=pad+gap;
  }else{
   fit(65);drawRule(y,paleGold,1);y-=12;flow(nonempty);y-=gap;
  }
 }
 function start(title:string,index:number,fresh=false){
  // Decide before changing the running title so a continuation is never mislabeled.
  const titleHeight=wrap(title,serif,27,WIDTH-42).length*31;
  if(fresh&&y<TOP-1)newPage(false);
  else if(y-titleHeight-95<BOTTOM)newPage(false);
  running=title;chapterPages.set(title,doc.getPageCount());
  if(y<TOP-1)y-=12;
  const top=y;
  page.drawText(String(index+1).padStart(2,"0"),{x:M,y:top-14,font:bold,size:12.5,color:gold});
  for(const row of wrap(title,serif,27,WIDTH-42)){
   page.drawText(row,{x:M+42,y:y-25,font:serif,size:27,color:navy});y-=31;
  }
  y-=7;drawRule(y,paleGold,1);y-=16;
 }
 function sourceSpecs(paragraph:string):Spec[]|null{
  const match=paragraph.match(/^(Source \([^)]+\): .+?) · (https?:\/\/\S+)( · (?:Search date signal|Publication date not established|Reviewed source date|Document date not established).*)$/);
  if(!match)return null;
  let url:URL;try{url=new URL(match[2]);if(!["http:","https:"].includes(url.protocol)||url.username||url.password)return null}catch{return null}
  return [{value:match[1],font:bold,size:11.25,leading:15,color:navy,gap:3,url:url.href},note(publisherIdentity(url.href)+match[3],9)];
 }
 const prefixes=[
  "Your stated priorities","Conditions you prefer not to recreate","Directions you kept in view",
  "The strongest next step is to test a direction in a controlled way","Your starting point",
  "You want more of","You want less of","In your own words","What you would do","Who might need this",
  "Possible income model (not a forecast)","Entry considerations","What to watch","Suggested starting experiment (optional)",
  "Test","What you want to learn","Time frame","Recorded status","Current assessment","Encouraging evidence",
  "Still needs proof","What could change our mind","Next step","Evidence at a glance",
  "What the source shows","What this means for you","Limit or counter-evidence","Your next verification step",
  "Uncertainty","Verify next","Priority research check"
 ];
 function specs(p:string):Spec[]{
  const prefix=prefixes.find(k=>p.startsWith(k+":"));
  if(prefix)return [label(prefix+":"),body(p.slice(prefix.length+1).trim(),9)];
  return [body(p)];
 }
 function groupHeading(p:string){return /^Reviewed finding: /.test(p)||/^(?:(?:BUSINESS|CAREER) · )?[A-Z_]+ · (?:UNRESOLVED|SUPPORTED|MIXED|CONTRADICTED):/.test(p)}
 function lensSpecs(p:string):Spec[]{
  const split=p.indexOf(":");return split<0?[heading(p)]:[label(p.slice(0,split+1),4),body(p.slice(split+1).trim())];
 }
 function listGroup(prefix:string,paragraphs:string[]){
  const head=label(prefix+":",5),items=paragraphs.map(p=>p.slice(prefix.length+1).trim());
  if(!items.length)return;
  fit(heightOf(head,WIDTH)+35);
  draw(head);
  for(const item of items){
   // Hanging indent without a separate text column: an identifying bullet
   // separates distinct signals while preserving the original wording.
   const s=body("• "+item,7);draw(s,M+9,WIDTH-9);
  }
  y-=4;
 }
 function cover(){
  running="Your Personalized Blueprint";
  // The title, recipient and package are a genuine cover hierarchy, not
  // multiple competing headings. Long names remain readable.
  const hero:Spec[]=[
   {value:"Your Personalized Blueprint",font:serif,size:36,leading:41,color:white,gap:15},
   {value:report.name,font:serif,size:24,leading:29,color:white,gap:12},
   {value:tier,font:bold,size:13,leading:18,color:paleGold,gap:8},
   {value:"CONFIDENTIAL · For the customer's personal review",font:sans,size:10.5,leading:14,color:white,gap:0}
  ];
  if(measure(hero,WIDTH-44)+44+15<=MAX-30)panel(hero,navy,paleGold,22,15);
  else flow(hero.map(s=>({...s,color:navy})));
 }
 newPage();cover();
 for(const [index,chapter] of report.chapters.entries()){
  const title=chapter.title,paragraphs=chapter.paragraphs.filter(p=>Boolean(researchDisplayText(p)));
  const fresh=["What we discovered","Possibilities worth exploring","Opportunity Intelligence and decision briefs","Source-checked findings and what they mean for you","Your next 90 days","Research evidence and sources"].includes(title);
  start(title,index,fresh);
  if(title==="Your Discovery summary"){
   for(const p of paragraphs){
    if(p.startsWith("The strongest next step"))panel(specs(p),ice,navy,13,10);
    else if(p.startsWith("These are signals"))flow([note(p)]);
    else flow(specs(p));
   }
   if(y-BOTTOM>=126){contentsSlot={page,top:y-7};y-=126;}
  }else if(title==="What we discovered"){
   for(let i=0;i<paragraphs.length;){
    const p=paragraphs[i],key=["You want more of","You want less of"].find(k=>p.startsWith(k+":"));
    if(key){let j=i+1;while(j<paragraphs.length&&paragraphs[j].startsWith(key+":"))j++;
     panel([label(key+":"),...paragraphs.slice(i,j).map(t=>body("• "+t.slice(key.length+1).trim(),4))],key==="You want more of"?ice:cream,key==="You want more of"?navy:gold,15,12);i=j;
    }else{flow(specs(p));i++}
   }
  }else if(title==="Your emerging profile and experience"){
   for(const p of paragraphs)panel(specs(p),cream,gold,15,10);
  }else if(title==="Possibilities worth exploring"||title==="Experiments"){
   // The compiler emits the title first, followed by its description or test.
   // For multiple opportunities, explicit known title boundaries are optional
   // metadata from the compiler; frozen legacy content uses its existing format.
   const titles=new Set(report.opportunityTitles||[]);
   for(let i=0;i<paragraphs.length;i++){
    const p=paragraphs[i];
    if(i===0||titles.has(p)){fit(67);flow([heading(p)]);drawRule(y);y-=10;}
    else if(p.startsWith("Suggested starting experiment (optional):")||p.startsWith("Test:"))panel(specs(p),ice,navy,13,11);
    else flow(specs(p));
   }
  }else if(title==="Opportunity Intelligence and decision briefs"){
   const titles=new Set(report.opportunityTitles||[]);
   for(let i=0;i<paragraphs.length;){
    const p=paragraphs[i],group=["Encouraging evidence","Still needs proof","What could change our mind"].find(k=>p.startsWith(k+":"));
    if(group){let j=i+1;while(j<paragraphs.length&&paragraphs[j].startsWith(group+":"))j++;listGroup(group,paragraphs.slice(i,j));i=j;continue}
    if(i===0||titles.has(p)){fit(85);flow([heading(p)]);}
    else if(p.startsWith("Current assessment:"))panel(specs(p),cream,gold,14,12);
    else if(p.startsWith("Next step:"))panel(specs(p),ice,navy,14,12);
    else if(p.startsWith("Evidence at a glance:"))panel(specs(p),cream,gold,14,12);
    else if(p.startsWith("Treat this assessment"))flow([note(p)]);
    else flow(specs(p));
    i++;
   }
  }else if(title==="Source-checked findings and what they mean for you"){
   for(let i=0;i<paragraphs.length;){
    const p=paragraphs[i];
    if(!groupHeading(p)){flow([note(p)]);i++;continue}
    let j=i+1;while(j<paragraphs.length&&!groupHeading(paragraphs[j]))j++;
    const details=paragraphs.slice(i+1,j);
    const name=p.replace(/^Reviewed finding: /,"");
    const action=details.filter(t=>t.startsWith("Your next verification step:"));
    const sources=details.filter(t=>sourceSpecs(t)!==null);
    const main=details.filter(t=>!action.includes(t)&&!sources.includes(t));
    const summary=[heading(name,9),...main.flatMap(specs)],next=action.flatMap(specs),refs=sources.flatMap(t=>sourceSpecs(t)||specs(t));
    const height=measure(summary,WIDTH-32)+32+12+(next.length?measure(next,WIDTH-26)+26+11:0)+measure(refs,WIDTH)+10;
    if(height<=MAX-30)fit(height);
    panel(summary,ice,navy,16,12);
    if(next.length)panel(next,cream,gold,13,11);
    if(refs.length)flow(refs);
    y-=12;i=j;
   }
  }else if(title==="Your next 90 days"){
   for(let i=0;i<paragraphs.length;){
    const p=paragraphs[i],phase=p.match(/^(Days (?:1–30|31–60|61–90) \| (?:Learn|Verify|Decide)): (.*)$/);
    if(phase){
     let j=i+1;while(j<paragraphs.length&&paragraphs[j].startsWith("Priority research check:"))j++;
     panel([heading(phase[1],7),body(phase[2],4),...paragraphs.slice(i+1,j).flatMap(specs)],i===0?ice:cream,i===0?navy:gold,13,11);i=j;
    }else{flow([note(p)]);i++}
   }
  }else if(title==="Research evidence and sources"){
   const titles=new Set(report.opportunityTitles||[]);
   for(let i=0;i<paragraphs.length;){
    const p=paragraphs[i];
    if(groupHeading(p)){
     let j=i+1;while(j<paragraphs.length&&!groupHeading(paragraphs[j])&&!titles.has(paragraphs[j]))j++;
     const group=[...lensSpecs(p),...paragraphs.slice(i+1,j).flatMap(t=>sourceSpecs(t)||specs(t))];
     // Evidence is deliberately lighter than the main decision pages; the
     // verification status, source title and exact link remain prominent.
     fit(Math.min(measure(group)+12,MAX-30));drawRule(y);y-=10;flow(group);y-=9;i=j;
    }else{flow(titles.has(p)?[heading(p)]:[note(p)]);i++}
   }
  }else{
   for(const p of paragraphs)flow(specs(p));
  }
  y-=8;
 }
 if(contentsSlot){
  const {page:coverPage,top}=contentsSlot;
  const sections=[
   ["Your profile","What we discovered"],
   ["Possibilities worth exploring","Possibilities worth exploring"],
   ["Opportunity decision briefs","Opportunity Intelligence and decision briefs"],
   ["Source-checked findings","Source-checked findings and what they mean for you"],
   ["Your 90-day action plan","Your next 90 days"],
   ["Evidence appendix","Research evidence and sources"]
  ].filter(([,key])=>chapterPages.has(key));
  coverPage.drawLine({start:{x:M,y:top},end:{x:W-M,y:top},color:paleGold,thickness:.8});
  coverPage.drawText("Inside your Blueprint",{x:M,y:top-20,font:serif,size:16,color:navy});
  const colWidth=(WIDTH-28)/2;
  sections.forEach(([name,key],i)=>{
   const x=M+(i%2)*(colWidth+28),baseline=top-42-Math.floor(i/2)*21;
   const num=String(chapterPages.get(key));
   coverPage.drawText(name,{x,y:baseline,font:sans,size:10.75,color:navy});
   coverPage.drawText(num,{x:x+colWidth-bold.widthOfTextAtSize(num,10.75),y:baseline,font:bold,size:10.75,color:gold});
  });
 }
 const pages=doc.getPages();if(pages.length>100)throw Error("REPORT_TOO_LONG");
 pages.forEach((p,i)=>{
  p.drawLine({start:{x:M,y:47},end:{x:W-M,y:47},color:paleGold,thickness:.65});
  p.drawText("Private and confidential",{x:M,y:30,font:sans,size:9.5,color:muted});
  const number=String(i+1)+" / "+String(pages.length);
  p.drawText(number,{x:W-M-bold.widthOfTextAtSize(number,9.5),y:30,font:bold,size:9.5,color:navy});
 });
 return doc.save();
}
