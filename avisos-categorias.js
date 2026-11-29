"use strict";

const estadosPistaCategorias={
 "1":{flag:"GREEN",message:"Bandera verde · pista despejada"},
 "2":{flag:"YELLOW",message:"Bandera amarilla"},
 "4":{flag:"SC",message:"Coche de seguridad desplegado"},
 "5":{flag:"RED",message:"Bandera roja"},
 "6":{flag:"VSC",message:"Coche de seguridad virtual desplegado"},
 "7":{flag:"VSC_ENDING",message:"Coche de seguridad virtual en retirada"}
};

function avisosPistaCategorias(data,finished=false) {
 const [when,state]=data.trackfeed??[];
 const current=estadosPistaCategorias[String(state?.Value??"")];
 const notes=Array.isArray(data.commentaryfeed?.[0]) ? data.commentaryfeed[0] : [];
 const snippets=[...new Set(notes.filter(note=>typeof note==="string").map(note=>note.trim()).filter(Boolean))];
 const flags={};
 if (finished) return {snippets,flags:{track:"CHEQUERED"},current:{flag:"CHEQUERED",message:"Bandera a cuadros · sesión terminada"},when:null};
 if (["GREEN","RED","SC","VSC","VSC_ENDING"].includes(current?.flag)) flags.track=current.flag;
 if (current?.flag==="YELLOW") {
  const explicit=String(state?.Message??"");
  const note=snippets.at(-1)??"";
  const source=/\b(?:turn|sector)\s*\d+\b/i.test(explicit)?explicit:note;
  const zones=[...source.matchAll(/\b(turn|sector)\s*([0-9]+)\b/gi)];
  if (zones.length===1 && !/\b(?:CLEARED|WITHDRAWN|GREEN)\b/i.test(source) &&
   (source===explicit || /\bYELLOW\b/i.test(source))) {
   const [,kind,id]=zones[0];
   flags[kind.toLowerCase()+":"+Number(id)]=/\bDOUBLE\b/i.test(source)?"DOUBLE YELLOW":"YELLOW";
  } else flags.notice="YELLOW";
 }
 return {snippets,flags,current,when};
}
