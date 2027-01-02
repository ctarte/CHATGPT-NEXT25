import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

export function verifyEditorialPresentation(bytes,expectedTier){
 const html=execFileSync('pdftotext',['-bbox','-','-'],{input:bytes,encoding:'utf8'});
 const words=[...html.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)];
 assert(words.length>50,'Editorial report text missing');
 assert(words.every(([,x0,y0,x1,y1])=>+x0>=43&&+x1<=569&&+y0>=15&&+y1<=771&&+x0<+x1&&+y0<+y1),'Text beyond safe PDF margins');
 assert([...html.matchAll(/<page[^>]*>([\s\S]*?)<\/page>/g)].every(([,p])=>(p.match(/<word /g)||[]).length>=12),'Empty or nearly empty report page');
 const extracted=execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8'});
 const pages=extracted.split('\f').filter(p=>p.trim());
 assert(pages[0]?.includes('Your Personalized Blueprint')&&pages[0]?.includes(expectedTier),'Editorial cover missing');
 return pages;
}
