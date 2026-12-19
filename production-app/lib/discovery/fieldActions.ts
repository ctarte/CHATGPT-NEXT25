import type {DiscoveryRecord} from "./record";
import {possibilityUniverse} from "./possibilities";

export type FieldLane="KEEP IN VIEW"|"INVESTIGATE"|"EXPERIMENT"|"DISCARD";

// Discovery and the dashboard historically used different labels for the
// same decisions. Interpret both formats without rewriting customer records.
export function fieldLane(value:unknown):FieldLane|null{
 switch(value){
  case "KEEP IN VIEW":case "KEEP IN MY FIELD":case "KEEP":return "KEEP IN VIEW";
  case "INVESTIGATE":return "INVESTIGATE";
  case "EXPERIMENT":return "EXPERIMENT";
  case "DISCARD":case "THAT DOESN’T FEEL RIGHT":return "DISCARD";
  default:return null;
 }
}
export function selectedDiscoveryFieldAction(value:unknown,button:string):boolean{
 const lane=fieldLane(value);
 return button==="THAT DOESN’T FEEL RIGHT"?lane==="DISCARD":button==="KEEP IN MY FIELD"?lane!==null&&lane!=="DISCARD":false;
}
export function fieldEntries(record:DiscoveryRecord|null){
 if(!record)return [];
 const actions=record.fieldActions||{};
 const explicit=Object.entries(actions).filter(([,action])=>fieldLane(action)!==null).map(([title])=>title);
 const interested=Object.entries(record.reactions||{}).filter(([,reaction])=>reaction==="SHOW ME MORE"||reaction==="CURIOUS")
  .map(([id])=>possibilityUniverse.find(p=>p.id===id)?.title).filter((title):title is string=>Boolean(title));
 return [...new Set([...explicit,...(record.briefsOpened||[]),...interested])].filter(title=>title.trim()).map(title=>({title,lane:fieldLane(actions[title])||"KEEP IN VIEW" as FieldLane}));
}
export function keptFieldTitles(record:DiscoveryRecord|null){
 return fieldEntries(record).filter(item=>item.lane!=="DISCARD").map(item=>item.title);
}
