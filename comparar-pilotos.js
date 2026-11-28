"use strict";

function comparisonLapSeconds(value) {
 const parts = String(value ?? "").match(/^(\d+):(\d{2}(?:\.\d+)?)$/);
 return parts ? Number(parts[1])*60+Number(parts[2]) : null;
}

function createDriverComparison(get,esc) {
 const first = get("mapCompareA"), second = get("mapCompareB");
 const demo = get("mapCompareDemo"), replay = get("mapCompareReplay");
 let rows=[], source="", signature, map, course, historical;
 const selected = () => [first,second].map(select=>rows.find(row=>String(row.id)===select.value));
 const formatSector = time => Number.isFinite(time) ? time.toFixed(3) : "—";
 function formatLap(time) {
  if (!Number.isFinite(time)) return "—";
  const milliseconds=Math.round(time*1000);
  return Math.floor(milliseconds/60000)+":"+((milliseconds%60000)/1000).toFixed(3).padStart(6,"0");
 }
 function render() {
  const [left,right] = selected();
  const ready = Boolean(left && right && left!==right);
  for (const [id,row,label] of [["mapCompareHeadA",left,"Piloto A"],["mapCompareHeadB",right,"Piloto B"]]) {
   const color = /^[a-f\d]{6}$/i.test(row?.color ?? "") ? "#"+row.color : "#8093ac";
   get(id).innerHTML = row ? '<span class="pilot-dot" style="background:'+color+'"></span>'+esc(row.name) : label;
  }
  demo.disabled = !ready || !map || !course;
  if (replay) replay.disabled = !ready || !map || !historical;
  get("mapCompareNote").textContent = !rows.length ? "Esperando datos de pilotos." :
   !ready ? "Elige dos pilotos distintos." : source;
  const metrics = [["Mejor vuelta",left?.best,right?.best,formatLap],
   ...[0,1,2].map(index=>["S"+(index+1),left?.sectors?.[index],right?.sectors?.[index],formatSector])];
  get("mapCompareTimes").innerHTML = metrics.map(([label,a,b,format])=>{
   const delta = Number.isFinite(a) && Number.isFinite(b) ? b-a : null;
   const difference = delta===null ? "—" : (delta>0?"+":"")+delta.toFixed(3);
   return '<tr><th scope="row">'+label+'</th><td>'+format(a)+'</td><td>'+format(b)+'</td><td>'+difference+'</td></tr>';
  }).join("");
 }
 first.onchange = second.onchange = render;
 demo.onclick = () => void map?.playComparison(selected(),true);
 if (replay) replay.onclick = () => void map?.playComparison(selected());
 return {
  setRows(nextRows,nextSource) {
   rows = nextRows; source = nextSource;
   const entries = rows.map(row=>[String(row.id),row.name]).sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
   const next = JSON.stringify(entries);
   if (signature!==next) {
    signature=next;
    for (const [index,select] of [first,second].entries()) {
     const previous=select.value;
     select.replaceChildren(new Option("Elige piloto",""));
     for (const [id,name] of entries) select.add(new Option(name,id));
     select.disabled=!entries.length;
     select.value=entries.some(([id])=>id===previous) ? previous : String(rows[index]?.id ?? "");
    }
   }
   render();
  },
  setMap(nextMap,hasCourse,hasHistorical) {
   map=nextMap; course=hasCourse; historical=hasHistorical;
   render();
  }
 };
}
