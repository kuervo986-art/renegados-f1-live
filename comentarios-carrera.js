"use strict";

function crearComentariosCarrera(status, list) {
 const timeFormat = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit", minute: "2-digit", second: "2-digit"
 });
 const maximumEntries = 40;
 const gapFormat = new Intl.NumberFormat("es-ES", {minimumFractionDigits: 3, maximumFractionDigits: 3});
 const trackMessages = {
  RED:"Bandera roja en pista.", YELLOW:"Bandera amarilla en todo el circuito.",
  "DOUBLE YELLOW":"Doble bandera amarilla en todo el circuito.", GREEN:"Bandera verde en pista.",
  SC:"Sale el coche de seguridad.", VSC:"Coche de seguridad virtual activado.",
  SC_ENDING:"El coche de seguridad se retira al final de la vuelta.",
  VSC_ENDING:"A punto de terminar el coche de seguridad virtual.", CHEQUERED:"Bandera a cuadros."
 };
 const battleAnnouncements = new Map();
 let trackState;
 let sessionId, previous, previousRound, updatedAt = -Infinity;

 function showStatus(message) {
  if (status.textContent !== message) status.textContent = message;
 }

 function reset(message = "Esperando datos de carrera…") {
  sessionId = previous = previousRound = undefined;
  trackState = undefined;
  battleAnnouncements.clear();
  updatedAt = -Infinity;
  list.replaceChildren();
  showStatus(message);
 }

 function suspend(message) {
  previous = undefined;
  showStatus(message);
 }

 function snapshot(drivers, isRace) {
  return new Map(drivers.map(driver => {
   const id = String(driver.RacingNumber);
   const position = Number(driver.Position);
   const driverState = {
    name: driver.LastName || driver.Tla || driver.BroadcastName || "Coche " + id,
    position: Number.isInteger(position) && position > 0 ? position : null,
    inPit: driver.InPit === true,
    pitOut: driver.PitOut === true,
    pitKnown: typeof driver.InPit === "boolean" && typeof driver.PitOut === "boolean"
   };
   if (isRace) {
    const rawGap = String(driver.IntervalToPositionAhead?.Value ?? driver.IntervalToPositionAhead ??
     driver.TimeDiffToPositionAhead?.Value ?? driver.TimeDiffToPositionAhead ?? "").trim();
    const bestLap = String(driver.BestLapTime?.Value ?? driver.BestLapTime ?? "").trim();
    const split = bestLap.match(/^(\d+):([0-5]\d\.\d{3})$/);
    driverState.interval = /^\+?\d+(?:\.\d+)?$/.test(rawGap) && Number(rawGap) > 0 ? Number(rawGap) : null;
    driverState.bestLap = split ? 60 * Number(split[1]) + Number(split[2]) : Infinity;
    driverState.bestLapLabel = bestLap;
    driverState.onTrack = driverState.pitKnown && !driverState.inPit && !driverState.pitOut &&
     !driver.Stopped && !driver.Retired;
   }
   return [id, driverState];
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

 function fastestLap(driverStates) {
  return [...driverStates.values()].reduce((best, driver) => driver.bestLap < (best?.bestLap ?? Infinity) ?
   driver : best, null);
 }

 function battles(before, after, when) {
  if (trackState && trackState !== "GREEN") return [];
  const places = new Map();
  for (const [id, driver] of after) {
   if (!driver.position) continue;
   if (places.has(driver.position)) return [];
   places.set(driver.position, id);
  }
  const close = [];
  for (const [id, driver] of after) {
   const aheadId = places.get(driver.position - 1);
   const ahead = after.get(aheadId), old = before.get(id), oldAhead = before.get(aheadId);
   if (!driver.onTrack || !ahead?.onTrack || !old?.onTrack || !oldAhead?.onTrack ||
       old.position !== driver.position || oldAhead.position !== ahead.position ||
       !(driver.interval > 0 && driver.interval <= 1) || !(old.interval > 0 && old.interval <= 1)) continue;
   const key = aheadId + "/" + id;
   if (when - (battleAnnouncements.get(key) ?? -Infinity) < 120000) continue;
   close.push({key, driver, ahead});
  }
  close.sort((a, b) => a.ahead.position - b.ahead.position);
  return close.slice(0, 2).map(({key, driver, ahead})=>{
   battleAnnouncements.set(key, when);
   return "P" + ahead.position + " en juego: " + driver.name + " está a " +
    gapFormat.format(driver.interval) + " s de " + ahead.name + ".";
  });
 }

 function updateTrack(session, flags, when) {
  if ((session.Key ?? session.Path) == null || (session.Key ?? session.Path) !== sessionId ||
      !Number.isFinite(when)) return;
  const next = flags.track;
  if (!Object.hasOwn(trackMessages, next) || next === trackState) return;
  if (next !== "GREEN" || trackState) addMessages([trackMessages[next]], when);
  trackState = next;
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
  const current = snapshot(drivers, isRace);
  const round = qualifying?.round;
  if (previous && previousRound === round) {
   const messages = [...pitChanges(previous, current), ...positionGains(previous, current, round)];
   if (isRace) {
    const best = fastestLap(current), oldBest = fastestLap(previous);
    if (best && oldBest && best.bestLap < oldBest.bestLap) {
     messages.unshift(best.name + " marca la vuelta rápida: " + best.bestLapLabel + ".");
    }
    messages.push(...battles(previous, current, when));
   }
   addMessages(messages, when);
  }
  previous = current;
  previousRound = round;
  showStatus(list.childElementCount ? "Comentarios automáticos del cronometraje." :
   "En directo. Esperando novedades del cronometraje.");
 }

 return { reset, suspend, update, updateTrack };
}
