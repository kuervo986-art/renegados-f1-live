"use strict";

function crearComentariosCarrera(status, list) {
 const timeFormat = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit", minute: "2-digit", second: "2-digit"
 });
 const maximumEntries = 40;
 let sessionId, previous, previousRound, updatedAt = -Infinity;

 function showStatus(message) {
  if (status.textContent !== message) status.textContent = message;
 }

 function reset(message = "Esperando datos de carrera…") {
  sessionId = previous = previousRound = undefined;
  updatedAt = -Infinity;
  list.replaceChildren();
  showStatus(message);
 }

 function suspend(message) {
  previous = undefined;
  showStatus(message);
 }

 function snapshot(drivers) {
  return new Map(drivers.map(driver => {
   const id = String(driver.RacingNumber);
   const position = Number(driver.Position);
   return [id, {
    name: driver.LastName || driver.Tla || driver.BroadcastName || "Coche " + id,
    position: Number.isInteger(position) && position > 0 ? position : null,
    inPit: driver.InPit === true,
    pitOut: driver.PitOut === true,
    pitKnown: typeof driver.InPit === "boolean" && typeof driver.PitOut === "boolean"
   }];
  }));
 }

 function positionGains(before, after, round) {
  if (before.size < 18 || before.size !== after.size) return [];
  const beforePlaces = new Set(), afterPlaces = new Set();
  const gains = [];
  for (const [id, now] of after) {
   const old = before.get(id);
   if (!old?.position || !now.position || beforePlaces.has(old.position) || afterPlaces.has(now.position)) return [];
   beforePlaces.add(old.position);
   afterPlaces.add(now.position);
   const gain = old.position - now.position;
   if (gain > 0) gains.push({ name: now.name, position: now.position, gain });
  }
  gains.sort((a, b) => Number(b.position === 1) - Number(a.position === 1) || b.gain - a.gain || a.position - b.position);
  return gains.slice(0, 4).map(({name, position}) => position === 1 ?
   name + (round ? " se coloca primero en Q" + round + "." : " pasa a liderar la carrera.") :
   name + " sube al puesto " + position + ".");
 }

 function pitChanges(before, after) {
  const messages = [];
  for (const [id, now] of after) {
   const old = before.get(id);
   if (!old?.pitKnown || !now.pitKnown) continue;
   if (now.pitOut && !old.pitOut) messages.push(now.name + " sale de boxes.");
   else if (now.inPit && !now.pitOut && !old.inPit) messages.push(now.name + " entra en boxes.");
  }
  return messages;
 }

 function addMessages(messages, when) {
  if (!messages.length) return;
  const atTop = list.scrollTop <= 1;
  const previousHeight = list.scrollHeight;
  const fragment = document.createDocumentFragment();
  for (const message of messages) {
   const entry = document.createElement("li");
   const time = document.createElement("time");
   const text = document.createElement("span");
   time.dateTime = new Date(when).toISOString();
   time.textContent = timeFormat.format(when);
   text.textContent = message;
   entry.append(time, text);
   fragment.append(entry);
  }
  list.prepend(fragment);
  const newHeight = list.scrollHeight;
  while (list.children.length > maximumEntries) list.lastElementChild.remove();
  if (!atTop) list.scrollTop += newHeight - previousHeight;
 }

 function update(session, drivers, when, isRace, qualifying) {
  if (!isRace && !qualifying) {
   if (sessionId !== undefined) reset();
   showStatus("Esperando una carrera o un sprint.");
   return;
  }
  const key = session.Key ?? session.Path;
  if (key == null || !Number.isFinite(when)) return;
  if (key !== sessionId) {
   reset(qualifying ? "Esperando datos de clasificación…" : undefined);
   sessionId = key;
  }
  const phase = String(session.SessionStatus ?? "").toLowerCase();
  if (qualifying?.complete || qualifying?.roundEnded) {
   suspend(qualifying.complete ? "Clasificación finalizada." : "Ronda terminada. Esperando la siguiente.");
   return;
  }
  if (!["started", "active"].includes(phase)) {
   const message = /^(finished|finali[sz]ed|ended)$/.test(phase) ? "Sesión terminada." :
    /^(aborted|suspended)$/.test(phase) ? "Sesión interrumpida." :
    qualifying ? "Esperando el inicio de la clasificación." : "Esperando el inicio de la carrera.";
   suspend(message);
   return;
  }
  if (when <= updatedAt) return;
  updatedAt = when;
  if (!drivers.length) {
   suspend("Esperando datos de los pilotos.");
   return;
  }
  const current = snapshot(drivers);
  const round = qualifying?.round;
  if (previous && previousRound === round) {
   addMessages([...pitChanges(previous, current), ...positionGains(previous, current, round)], when);
  }
  previous = current;
  previousRound = round;
  showStatus(list.childElementCount ? "Comentarios automáticos del cronometraje." :
   "En directo. Esperando cambios de posición o de boxes.");
 }

 return { reset, suspend, update };
}
