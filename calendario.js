"use strict";

// Circuit IDs match circuits.geojson. Dates are the published event windows, inclusive.
const events = {
 bahrain: ["Baréin", "12/03", "14/03", "bh-2002"],
 jeddah: ["Yeda", "19/03", "21/03", "sa-2021"],
 australia: ["Australia", "02/04", "04/04", "au-1953"],
 japan: ["Japón", "09/04", "11/04", "jp-1962"],
 china: ["China", "16/04", "18/04", "cn-2004"],
 miami: ["Miami", "30/04", "02/05", "us-2022"],
 canada: ["Canadá", "21/05", "23/05", "ca-1978"],
 monaco: ["Mónaco", "04/06", "06/06", "mc-1929"],
 portugal: ["Portugal", "18/06", "20/06", "pt-2008"],
 greatBritain: ["Gran Bretaña", "02/07", "04/07", "gb-1948"],
 austria: ["Austria", "09/07", "11/07", "at-1969"],
 belgium: ["Bélgica", "23/07", "25/07", "be-1925"],
 hungary: ["Hungría", "30/07", "01/08", "hu-1986"],
 italy: ["Italia", "03/09", "05/09", "it-1922"],
 spain: ["España", "10/09", "12/09", "es-2026"],
 azerbaijan: ["Azerbaiyán", "24/09", "26/09", "az-2016"],
 turkey: ["Turquía", "01/10", "03/10", "tr-2005"],
 singapore: ["Singapur", "08/10", "10/10", "sg-2008"],
 usa: ["Estados Unidos", "22/10", "24/10", "us-2012"],
 mexico: ["México", "29/10", "31/10", "mx-1962"],
 brazil: ["São Paulo", "05/11", "07/11", "br-1940"],
 lasVegas: ["Las Vegas", "18/11", "20/11", "us-2023"],
 qatar: ["Catar", "03/12", "05/12", "qa-2004"],
 abuDhabi: ["Abu Dabi", "10/12", "12/12", "ae-2009"]
};

const fiaJunior = "https://www.fia.com/news/fia-formula-2-and-formula-3-championships-announce-2027-calendars";
const juniorStarts = {canada: "20/05", monaco: "03/06"};
const junior = ["bahrain", "jeddah", "australia", "canada", "monaco", "greatBritain", "austria", "italy", "spain"];
const categories = {
 f1: {name: "Fórmula 1", rounds: Object.keys(events), source: "https://www.formula1.com/en/racing/2027", monitor: "./monitor.html"},
 f2: {name: "Fórmula 2", rounds: [...junior, "azerbaijan", "turkey", "mexico", "qatar", "abuDhabi"], starts: juniorStarts, source: fiaJunior},
 f3: {name: "Fórmula 3", rounds: [...junior, "turkey"], starts: juniorStarts, source: fiaJunior},
 academy: {name: "F1 Academy", rounds: ["jeddah", "china", "canada", "greatBritain", "hungary", "usa", "lasVegas"],
  source: "https://www.f1academy.com/Latest/20wcZgebNyW8DEsTvASDqz/f1-academy-reveals-2027-calendar"}
};
const sprintRounds = new Set(["bahrain", "australia", "japan", "canada", "monaco", "greatBritain", "italy", "brazil", "qatar", "abuDhabi"]);
// Add published session starts as ISO 8601 timestamps with a UTC offset.
const sessionSchedules = {};
const madridDay = new Intl.DateTimeFormat("sv-SE", {timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit"});
const dateLabel = new Intl.DateTimeFormat("es-ES", {timeZone: "UTC", day: "numeric", month: "short"});
const sessionLabel = new Intl.DateTimeFormat("es-ES", {timeZone: "Europe/Madrid", weekday: "short", hour: "2-digit", minute: "2-digit"});
const content = document.querySelector("#calendarContent");
const tabs = document.querySelectorAll(".calendar-nav a");
const circuitRequest = fetch("./circuits.geojson")
 .then(response => response.ok ? response.json() : null)
 .then(data => new Map((data?.features ?? []).map(feature => [feature.properties.id, feature])))
 .catch(() => new Map());

function iso(value) {
 const [day, month] = value.split("/");
 return "2027-" + month + "-" + day;
}

function renderDate(start, end) {
 return dateLabel.formatRange(new Date(iso(start)), new Date(iso(end)));
}

function drawTrack(canvas, points) {
 if (!points?.length) return;
 const scaleLongitude = Math.cos(points[0][1] * Math.PI / 180);
 const planar = points.map(([lon, lat]) => [lon * scaleLongitude, lat]);
 const xs = planar.map(([x]) => x), ys = planar.map(([,y]) => y);
 const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
 const scale = Math.min(290 / (maxX - minX), 145 / (maxY - minY));
 const ctx = canvas.getContext("2d");
 if (!ctx || !Number.isFinite(scale)) return;
 ctx.beginPath();
 for (const [index, [x, y]] of planar.entries()) {
  const posX = 180 + (x - (minX + maxX) / 2) * scale;
  const posY = 90 - (y - (minY + maxY) / 2) * scale;
  if (index === 0) ctx.moveTo(posX, posY);
  else ctx.lineTo(posX, posY);
 }
 ctx.lineJoin = "round";
 ctx.lineCap = "round";
 ctx.strokeStyle = "#30445d";
 ctx.lineWidth = 9;
 ctx.stroke();
 ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue("--accent").trim();
 ctx.lineWidth = 2.5;
 ctx.stroke();
}

function clock(value) {
 return value ? sessionLabel.format(new Date(value)) : "Horario por confirmar";
}

async function renderCalendar() {
 const selected = location.hash.slice(1);
 const key = Object.hasOwn(categories, selected) ? selected : "f1";
 const category = categories[key];
 content.className = key;
 content.setAttribute("aria-busy", "true");
 for (const link of tabs) {
  if (link.hash === "#" + key) link.setAttribute("aria-current", "true");
  else link.removeAttribute("aria-current");
 }

 const today = madridDay.format(new Date());
 const rounds = category.rounds.map((id, index) => {
  const [name, defaultStart, end, track] = events[id];
  return {id, name, start: category.starts?.[id] ?? defaultStart, end, track, number: index + 1};
 });
 const next = rounds.find(round => iso(round.end) >= today);
 const focus = next ?? rounds.at(-1);
 const monitor = category.monitor ?? "./categorias.html?serie=" + key;
 const circuits = await circuitRequest;
 if (location.hash.slice(1) !== selected) return;
 const track = round => circuits.get(round.track)?.properties.name ?? round.name;
 const timing = '<a class="button" href="' + monitor + '">Ir al cronometraje</a>';
 content.innerHTML = `
 <div class="panel calendar-feature">
  <div>
   <p class="calendar-kicker">${next ? (today >= iso(next.start) ? "En el calendario de hoy" : "Próxima cita") : "Última cita"} · ${category.name}</p>
   <h2>${focus.name}</h2>
   <p>${renderDate(focus.start, focus.end)} · ${track(focus)}</p>
   <div class="actions"><a class="button" href="#ronda-${focus.number}" data-open-round>Ver fin de semana</a>${timing}</div>
  </div>
  <canvas width="360" height="180" aria-hidden="true"></canvas>
 </div>
 <div class="calendar-list-head"><h2>${category.name} · ${rounds.length} rondas</h2><a href="${category.source}" target="_blank" rel="noopener">Calendario oficial ↗</a></div>
 <div class="calendar-rounds">${rounds.map(round => {
  const sprint = key === "f1" && sprintRounds.has(round.id);
  const f1Sessions = sprint ?
   ["Entrenamientos libres 1", "Clasificación al sprint", "Sprint", "Clasificación", "Carrera"] :
   ["Entrenamientos libres 1", "Entrenamientos libres 2", "Entrenamientos libres 3", "Clasificación", "Carrera"];
  const sessions = sessionSchedules[key]?.[round.id] ?? (key === "f1" ? f1Sessions.map(name => [name, null]) : []);
  return `<details class="panel calendar-round${round === next ? " next" : ""}" id="ronda-${round.number}">
   <summary><span class="dates">${renderDate(round.start, round.end)}</span><span><strong>${round.number}. ${round.name}${sprint ? " · Sprint" : ""}</strong><small>${track(round)}</small></span></summary>
   <div class="calendar-detail">
    ${sessions.length ? '<ul class="session-list">' + sessions.map(([name, start]) => '<li><span>' + name + '</span><span>' + clock(start) + '</span></li>').join("") + '</ul>' :
     '<span class="muted">Horario de sesiones por confirmar</span>'}
    ${timing}
   </div>
  </details>`;
 }).join("")}</div>
 <p class="note">Los horarios se mostrarán en hora peninsular española cuando estén confirmados.</p>`;
 const points = circuits.get(focus.track)?.geometry.coordinates;
 const canvas = content.querySelector("canvas");
 canvas.hidden = !points;
 if (points) drawTrack(canvas, points);
 content.querySelector("[data-open-round]").onclick = event => {
  event.preventDefault();
  const entry = document.getElementById(event.currentTarget.hash.slice(1));
  entry.open = true;
  entry.querySelector("summary").focus({preventScroll:true});
  entry.scrollIntoView({block:"start"});
 };
 content.setAttribute("aria-busy", "false");
}

window.addEventListener("hashchange", renderCalendar);
renderCalendar();
