"use strict";

function textoMeteorologiaMapa(raw,periodo="") {
 const wrapped=raw?.Weather??raw;
 const wx=wrapped?.WeatherData??wrapped;
 const decimal=new Intl.NumberFormat("es-ES",{maximumFractionDigits:1});
 const measurements=[
  ["Aire",wx?.AirTemp??wx?.AirTemperature??wx?.air_temperature," °C"],
  ["Pista",wx?.TrackTemp??wx?.TrackTemperature??wx?.track_temperature," °C"],
  ["Humedad",wx?.Humidity??wx?.humidity," %"],
  ["Viento",wx?.WindSpeed??wx?.wind_speed," m/s"]
 ];
 const values=measurements.flatMap(([label,value,unit])=>{
  if ((typeof value!=="number" && typeof value!=="string") || String(value).trim()==="" || !Number.isFinite(Number(value))) return [];
  return [label+" "+decimal.format(Number(value))+unit];
 });
 const rain=String(wx?.Rainfall??wx?.rainfall??"").trim().toLowerCase();
 if (["1","true","0","false"].includes(rain)) values.push(rain==="1" || rain==="true"?"Lluvia detectada":"Sin lluvia detectada");
 return values.length ? [periodo,...values].filter(Boolean).join(" · ") : "Meteorología no disponible";
}
