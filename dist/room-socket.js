// Explicit transport injection; default CoopClient remains same-origin HTTP.
// A request is never transparently replayed: the caller owns ACK/retry semantics.
export class RoomSocketTransport{
 constructor(url,{protocols,WebSocketClass=globalThis.WebSocket}={}){this.url=url;this.protocols=protocols;this.Socket=WebSocketClass;this.id=0;this.pending=new Map();this.socket=null;this.opening=null;this.disposed=false;}
 connect(){
  if(this.disposed)return Promise.reject(new Error('Transport closed'));
  if(this.socket?.readyState===1)return Promise.resolve(this.socket);
  if(this.opening)return this.opening;
  let socket;
  try{socket=this.protocols?new this.Socket(this.url,this.protocols):new this.Socket(this.url);}catch(e){return Promise.reject(e);}
  this.socket=socket;
  const p=new Promise((resolve,reject)=>{
   let settled=false;const timer=setTimeout(()=>{fail(new Error('WebSocket open timeout'));try{socket.close();}catch{}},2500);
   const fail=e=>{if(!settled){settled=true;clearTimeout(timer);reject(e);}};
   const closed=()=>{fail(new Error('WebSocket disconnected'));if(this.socket===socket){this.socket=null;this.opening=null;}for(const [id,r] of this.pending)if(r.socket===socket){this.pending.delete(id);r.finish(new Error('WebSocket disconnected'));}};
   socket.addEventListener('open',()=>{if(this.socket!==socket||this.disposed){fail(new Error('Transport closed'));try{socket.close();}catch{}return;}if(!settled){settled=true;clearTimeout(timer);resolve(socket);}});
   socket.addEventListener('close',closed);
   socket.addEventListener('error',()=>{closed();try{socket.close();}catch{}});
   socket.addEventListener('message',event=>{
    let f;try{f=JSON.parse(event.data);}catch{return;}
    const r=this.pending.get(f?.id);if(!r||r.socket!==socket||!Number.isInteger(f.status)||f.status<200||f.status>599)return;
    this.pending.delete(f.id);r.finish(null,new Response(JSON.stringify(f.data??{}),{status:f.status,headers:{'Content-Type':'application/json'}}));
   });
  });
  this.opening=p;
  void p.finally(()=>{if(this.opening===p)this.opening=null;}).catch(()=>{});
  return p;
 }
 async request(body,{signal}={}){
  if(signal?.aborted)throw signal.reason;
  const socket=await this.connect();
  if(signal?.aborted)throw signal.reason;
  if(socket.readyState!==1||this.disposed)throw new Error('WebSocket disconnected');
  if(this.pending.size>=8)throw new Error('WebSocket backpressure');
  const id=++this.id,wire=JSON.stringify({id,body});
  if(new TextEncoder().encode(wire).byteLength>12000)throw Object.assign(new Error('Request too large'),{status:413});
  return new Promise((resolve,reject)=>{
   let done=false,timer;
   const abort=()=>finish(signal.reason??new Error('Request aborted'));
   const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);this.pending.delete(id);if(error)reject(error);else resolve(value);};
   this.pending.set(id,{socket,finish});
   signal?.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>finish(new Error('WebSocket reply timeout')),body.op==='sync'?3000:10000);
   if(signal?.aborted){abort();return;}
   try{socket.send(wire);}catch(e){finish(e);}
  });
 }
 close(){this.disposed=true;for(const r of [...this.pending.values()])r.finish(new Error('Transport closed'));try{this.socket?.close(1000,'closed');}catch{}this.socket=null;}
}
