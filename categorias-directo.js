"use strict";

function conectarCronometraje(url,serie,onData,onStatus) {
 const base=url+"/streaming";
 const params=new URLSearchParams({clientProtocol:"2.1",connectionData:JSON.stringify([{name:"streaming"}])});
 const abort=new AbortController();
 let socket, refresh, watchdog, reconnect, stopped=false, requestId=0, started=false;

 function cleanup() {
  clearInterval(refresh);
  clearTimeout(watchdog);
  watchdog=null;
  if (socket) {
   socket.onclose=null;
   socket.close();
   socket=null;
  }
 }
 function retry() {
  if (stopped) return;
  cleanup();
  started=false;
  onStatus("Conexión interrumpida. Reintentando el cronometraje oficial…");
  clearTimeout(reconnect);
  reconnect=setTimeout(connect,5000);
 }
 async function receive(path,query) {
  const response=await fetch(base+"/"+path+"?"+query,{
   credentials:"omit",cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(10000)])
  });
  if (!response.ok) throw Error("Cronometraje "+response.status);
  return response.json();
 }
 function request() {
  if (socket?.readyState!==WebSocket.OPEN || watchdog) return;
  socket.send(JSON.stringify({
   H:"streaming",M:"getData2",I:requestId++,
   A:[serie,["data","sessionfeed","weatherfeed","racedetailsfeed","trackfeed","timefeed","commentaryfeed"]]
  }));
  clearTimeout(watchdog);
  watchdog=setTimeout(retry,10000);
 }
 async function connect() {
  if (stopped) return;
  try {
   const handshake=await receive("negotiate",params);
   if (stopped) return;
   if (!handshake.ConnectionToken || handshake.TryWebSockets===false) throw Error("Transporte no disponible");
   const query=new URLSearchParams(params);
   query.set("connectionToken",handshake.ConnectionToken);
   query.set("transport","webSockets");
   socket=new WebSocket(base.replace(/^https:/,"wss:")+"/connect?"+query);
   socket.onclose=retry;
   watchdog=setTimeout(retry,12000);
   socket.onmessage=async event=>{
    const from=event.target;
    if (stopped || socket!==from) return;
    try {
     const message=JSON.parse(event.data);
     if (message.S===1 && !started) {
      started=true;
      await receive("start",query);
      if (stopped || socket!==from) return;
      clearTimeout(watchdog);
      watchdog=null;
      request();
      refresh=setInterval(request,6000);
     } else if (Object.hasOwn(message,"R")) {
      clearTimeout(watchdog);
      watchdog=null;
      onData(message.R??{});
     } else if (message.E) retry();
    } catch {
     if (socket===from) retry();
    }
   };
  } catch {
   retry();
  }
 }
 void connect();
 return ()=>{
  stopped=true;
  abort.abort();
  clearTimeout(reconnect);
  cleanup();
 };
}
