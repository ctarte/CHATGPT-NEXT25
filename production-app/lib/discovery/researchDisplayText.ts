// Preserve the raw provider evidence privately. Normalize search-result display text
// for the approved WinAnsi PDF fonts; unknown meaningful glyphs are explicitly identified.
export function researchDisplayText(value:unknown):string{
 if(typeof value!=="string")return "";
 const entities:Record<string,string>={amp:"&",quot:'"',apos:"'",lt:"<",gt:">",nbsp:" ",ndash:"–",mdash:"—",hellip:"…",rsquo:"’",lsquo:"‘",rdquo:"”",ldquo:"“"};
 const decoded=value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(whole,entity:string)=>{
  if(entity[0]==="#"){const n=entity[1].toLowerCase()==="x"?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):whole;}
  return entities[entity.toLowerCase()]||whole;
 }).normalize("NFC").replace(/\u0097/g,"—").replace(/[\u0000-\u001f\u007f-\u009f]/g," ")
  .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufe0e\ufe0f]/g,"")
  .replace(/[\ue000-\uf8ff]/g," ").replace(/✓/g,"[check]").replace(/→/g," -> ");
 return Array.from(decoded).map(c=>/^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]$/u.test(c)?c:"[U+"+c.codePointAt(0)!.toString(16).toUpperCase()+"]").join("").replace(/\s+/g," ").trim();
}
