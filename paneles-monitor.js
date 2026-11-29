"use strict";

function configurarPanelesMonitor(grid, {swapButton, resetButton}) {
 const storageKey="renegados-distribucion-monitor-v1";
 const columnCount=3, minHeight=175, maxHeight=1800;
 // Keep these IDs stable so saved layouts survive markup changes.
 const selectors=["#timing","#map","#fia","#limits","#sectors","#raceCommentary","#radios"];
 const defaultColumns=[["panel-5","panel-1"],["panel-0","panel-3"],["panel-2","panel-4","panel-6"]];
 const panels=new Map(selectors.map((selector,index)=>["panel-"+index,grid.querySelector(selector).closest(".panel")]));
 const heights=new Map();
 const columns=Array.from({length:columnCount},()=>{
  const column=document.createElement("div");
  column.className="monitor-column";
  return column;
 });
 let widths=[1,1,1];
 let dragged=null, dropMark=null;
 const wide=matchMedia("(min-width:901px)");

 function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
 }

 function save() {
  const order=columns.map(column=>[...column.children].map(panel=>panel.dataset.panelId));
  try { localStorage.setItem(storageKey,JSON.stringify({order,widths,heights:Object.fromEntries(heights)})); } catch {}
 }

 function applyWidths(values) {
  widths=values;
  grid.style.setProperty("--monitor-columns",widths.map(width=>"minmax(0,"+width+"fr)").join(" "));
 }

 function resizeHeight(panel,height) {
  const size=Math.round(Math.max(minHeight,Math.min(maxHeight,height)));
  panel.style.setProperty("--panel-height",size+"px");
  heights.set(panel.dataset.panelId,size);
 }

 function resizeWidth(column,pixels,startingWidths) {
  if (!wide.matches) return;
  const index=columns.indexOf(column);
  const fromLeft=index===columnCount-1;
  const neighbor=fromLeft ? index-1 : index+1;
  const available=grid.clientWidth-12*(columnCount-1);
  if (available<=0) return;
  const total=startingWidths.reduce((a,b)=>a+b,0);
  const shared=startingWidths[index]+startingWidths[neighbor];
  const minimum=Math.min(shared/2,220*total/available);
  const size=Math.max(minimum,Math.min(shared-minimum,startingWidths[index]+(fromLeft?-pixels:pixels)*total/available));
  const next=[...startingWidths];
  next[index]=size;
  next[neighbor]=shared-size;
  applyWidths(next);
 }

 function makeResizable(panel,title) {
  const body=document.createElement("div");
  body.className="monitor-panel-body";
  while (title.nextSibling) body.append(title.nextSibling);
  const footer=document.createElement("div");
  footer.className="monitor-panel-footer";
  const handle=document.createElement("button");
  handle.className="monitor-resize-handle";
  handle.type="button";
  handle.setAttribute("aria-label","Cambiar tamaño de "+title.textContent.trim()+" con las flechas");
  handle.title="Arrastra para ajustar altura y ancho de la columna · También puedes usar las flechas";
  footer.append(handle);
  panel.append(body,footer);
  let resize;
  handle.addEventListener("pointerdown",event=>{
   if (!event.isPrimary || event.button!==0) return;
   resize={x:event.clientX,y:event.clientY,height:panel.getBoundingClientRect().height,widths:[...widths]};
   handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove",event=>{
   if (!resize || !handle.hasPointerCapture(event.pointerId)) return;
   const dy=event.clientY-resize.y;
   const dx=event.clientX-resize.x;
   if (dy || heights.has(panel.dataset.panelId)) resizeHeight(panel,resize.height+dy);
   resizeWidth(panel.parentElement,dx,resize.widths);
  });
  handle.addEventListener("lostpointercapture",()=>{
   if (!resize) return;
   resize=null;
   save();
  });
  handle.addEventListener("keydown",event=>{
   const direction={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
   if (!direction) return;
   event.preventDefault();
   const [x,y]=direction;
   if (y) resizeHeight(panel,panel.getBoundingClientRect().height+y*20);
   if (x) resizeWidth(panel.parentElement,x*20,widths);
   save();
  });
 }

 function place(order) {
  const assigned=new Set();
  order.forEach((items,index)=>{
   for (const id of items) {
    if (!panels.has(id) || assigned.has(id)) continue;
    columns[index].append(panels.get(id));
    assigned.add(id);
   }
  });
  defaultColumns.forEach((items,index)=>{
   for (const id of items) if (!assigned.has(id)) columns[index].append(panels.get(id));
  });
 }

 for (const [id,panel] of panels) {
  panel.dataset.panelId=id;
  const title=panel.querySelector("h2");
  title.draggable=true;
  title.title="Arrastra desde aquí para mover el panel";
  makeResizable(panel,title);
 }
 const saved=read(storageKey);
 const oldOrder=read("renegados-panel-order-v4");
 const oldDocked=read("renegados-circuit-under-commentary-v1");
 let order=defaultColumns;
 if (Array.isArray(saved?.order) && saved.order.length===columnCount && saved.order.every(Array.isArray)) {
  order=saved.order;
 } else if (Array.isArray(oldOrder) && oldDocked===false) {
  order=columns.map((_,index)=>oldOrder.filter((id,position)=>position%columnCount===index));
 }
 place(order);
 grid.append(...columns);
 if (Array.isArray(saved?.widths) && saved.widths.length===columnCount && saved.widths.every(width=>Number.isFinite(width)&&width>0)) {
  applyWidths(saved.widths);
 }
 for (const [id,height] of Object.entries(saved?.heights??{})) {
  if (panels.has(id) && Number.isFinite(height)) resizeHeight(panels.get(id),height);
 }

 function targetAt(event) {
  const column=event.target.closest(".monitor-column");
  if (!column) return null;
  const hit=event.target.closest("[data-panel-id]");
  if (hit===dragged) return null;
  const panel=hit??[...column.children].find(candidate=>candidate!==dragged && !candidate.hidden &&
   candidate.getBoundingClientRect().top>event.clientY);
  const rect=panel?.getBoundingClientRect();
  const after=rect && event.clientY>rect.top+rect.height/2;
  return {column,panel,after};
 }

 function clearMark() {
  dropMark?.removeAttribute("data-drop");
  dropMark=null;
 }

 grid.addEventListener("dragstart",event=>{
  const title=event.target.closest("h2[draggable=true]");
  if (!title) return;
  dragged=title.closest("[data-panel-id]");
  dragged.classList.add("dragging");
  grid.classList.add("moving-panels");
  event.dataTransfer.effectAllowed="move";
  event.dataTransfer.setData("text/plain",dragged.dataset.panelId);
 });
 grid.addEventListener("dragover",event=>{
  if (!dragged) return;
  const target=targetAt(event);
  clearMark();
  if (!target) return;
  event.preventDefault();
  event.dataTransfer.dropEffect="move";
  dropMark=target.panel??target.column;
  dropMark.dataset.drop=target.panel?(target.after?"after":"before"):"end";
 });
 grid.addEventListener("dragleave",event=>{
  if (!grid.contains(event.relatedTarget)) clearMark();
 });
 grid.addEventListener("drop",event=>{
  if (!dragged) return;
  const target=targetAt(event);
  if (!target) return;
  event.preventDefault();
  if (target.panel) target.column.insertBefore(dragged,target.after?target.panel.nextSibling:target.panel);
  else target.column.append(dragged);
  clearMark();
  save();
 });
 grid.addEventListener("dragend",()=>{
  dragged?.classList.remove("dragging");
  dragged=null;
  clearMark();
  grid.classList.remove("moving-panels");
 });

 swapButton.onclick=()=>{
  const limits=panels.get("panel-3"), sectors=panels.get("panel-4");
  const marker=document.createComment("cambio");
  limits.before(marker);
  sectors.before(limits);
  marker.replaceWith(sectors);
  save();
 };
 resetButton.onclick=()=>{
  place(defaultColumns);
  applyWidths([1,1,1]);
  for (const panel of panels.values()) panel.style.removeProperty("--panel-height");
  heights.clear();
  save();
 };
}
