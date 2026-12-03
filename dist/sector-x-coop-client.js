// Isolated Sector X beta client. Server owns HP, cargo, attack clocks and physics checkpoints.
import {encodeXMotion,decodeXMotion,X_MAX_BATCH,X_PREDICTION_LIMIT} from './sector-x-motion.js';
import {appendRemote,remoteAt} from './net-smoothing.js';
import {basis} from './world.js';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function api(body){const sent=performance.now();const r=await fetch('/api/sector-x-room',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(4500)});const v=await r.json();if(!r.ok)throw Object.assign(new Error(v.error??'서버 오류'),{status:r.status});return {value:v,rtt:performance.now()-sent};}
function deviceKey(){try{return localStorage.getItem('gdg.profile.v1')??'';}catch{return '';}}
function saveSession(v){try{sessionStorage.setItem('gdg.x.coop.session',JSON.stringify(v));}catch{}}
function readSession(){try{return JSON.parse(sessionStorage.getItem('gdg.x.coop.session')??'null');}catch{return null;}}
export function hydrateBossPose(raw){if(!raw)return null;const bones=new Float32Array(240),contactBones=new Float32Array(240);for(const a of [bones,contactBones])for(let i=0;i<15;i++)for(let k=0;k<4;k++)a[i*16+k*5]=1;bones.set(raw.bones??[]);contactBones.set(raw.contactBones??[]);return {...raw,root:new Float32Array(raw.root),bones,contactBones};}
export class XCoopClient{
 constructor(room,token,invite,snapshot){this.room=room;this.token=token;this.invite=invite??'';this.snapshot=snapshot;this.seq=snapshot.ack??0;this.frameSeq=snapshot.frameAccepted??0;this.useSeq=snapshot.useAck??0;this.frames=[];this.stopFence=null;this.localNotice='';this.actions=[];this.closed=false;this.running=false;this.tracks=new Map();this.lastReceived=performance.now();this.rtt=0;this.samples=[];this.seenAttack=0;this.errors=0;this.totalErrors=0;this.corrections=0;this.hardCorrections=0;this.combatCorrections=0;this.holdCount=0;this.wasHolding=false;this.accept(snapshot,0);}
 accept(s,rtt){if(!s||s.room!==this.room||s.revision<(this.snapshot?.revision??-1))return false;this.snapshot=s;this.lastReceived=performance.now();this.rtt=this.rtt?this.rtt*.8+rtt*.2:rtt;if(rtt>0){this.samples.push(rtt);if(this.samples.length>180)this.samples.shift();}this.errors=0;this.frames=s.self.hp>0&&s.phase==='playing'?this.frames.filter(f=>f[0]>(s.frameAck??0)):[];this.seq=Math.max(this.seq,s.ack??0);this.frameSeq=Math.max(this.frameSeq,s.frameAccepted??0);this.useSeq=Math.max(this.useSeq,s.useAck??0);if(this.stopFence!==null&&(s.frameAck??0)>=this.stopFence)this.stopFence=null;if(s.self.hp<=0){this.frameSeq=s.frameAccepted??0;this.stopFence=null;this.wasHolding=false;}
 for(const p of s.players)if(p.id!==s.you)this.tracks.set(p.id,appendRemote(this.tracks.get(p.id),p,this.lastReceived-rtt*.5,this.lastReceived,s.serverTime));for(const id of this.tracks.keys())if(!s.players.some(p=>p.id===id))this.tracks.delete(id);
 this.onSnapshot?.(s);return true;}
 get rtt95(){if(!this.samples.length)return 0;const s=this.samples.slice().sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.ceil(s.length*.95)-1)];}
 get healthy(){return !this.closed&&performance.now()-this.lastReceived<1100;}
 get canMove(){return !this.closed&&this.stopFence===null&&this.snapshot.phase==='playing'&&this.snapshot.self.hp>0;}
 get predictionHeld(){return this.canMove&&(!this.healthy||this.frames.length>=X_PREDICTION_LIMIT);}
 addFrame(held,yaw,pitch,jump,use){if(!this.canMove||this.predictionHeld){if(this.predictionHeld&&!this.wasHolding){this.holdCount++;this.wasHolding=true;}return null;}this.wasHolding=false;if(use)this.useSeq++;const f=encodeXMotion(++this.frameSeq,held,Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch,jump,use?this.useSeq:0);this.frames.push(f);return decodeXMotion(f);}
 stop(){if(this.snapshot.phase!=='playing'||this.stopFence!==null)return;this.stopFence=this.frameSeq;if(this.frames.some(f=>f[5]>0))this.localNotice='연결 지연 또는 입력 해제 · E키를 다시 누르세요.';this.frames=[];}
 action(op){return new Promise((resolve,reject)=>{if(this.closed)return reject(Error('연결 종료'));this.actions.push({op,resolve,reject});});}
 async run(){if(this.running)return;this.running=true;while(!this.closed){const start=performance.now();let action=this.actions.shift();try{
 let body={room:this.room,token:this.token};
 if(action)body={...body,op:action.op,...(action.op==='start'?{invite:this.invite,key:deviceKey()}:{})};
 else if(this.snapshot.phase==='playing'){
  const pending=this.frames.filter(f=>f[0]>(this.snapshot.frameAccepted??0)).slice(0,X_MAX_BATCH);
  body={...body,op:'sync',seq:++this.seq,frames:this.stopFence!==null?[]:pending,observedAttack:this.seenAttack,...(this.stopFence!==null?{stop:true,fence:this.stopFence}:{})};
 }else body={...body,op:'status'};
 const {value,rtt}=await api(body);if(value.snapshot)this.accept(value.snapshot,rtt);if(action){action.resolve(value);if(action.op==='leave'){this.closed=true;saveSession(null);}}
 }catch(e){this.errors++;this.totalErrors++;this.onError?.(e);if(action)action.reject(e);if([401,404].includes(e.status)){this.closed=true;saveSession(null);this.onClosed?.(e);}/* Transient failures retain inputs for retransmission. */}
 const interval=this.snapshot.phase==='playing'?Math.max(85,Math.min(210,this.rtt*.60)):450;await wait(Math.max(this.errors?180:10,interval-(performance.now()-start)));}
 this.running=false;for(const a of this.actions.splice(0))a.reject(Error('연결 종료'));}
 peerLayers(s){const out=[],now=performance.now();for(const p of this.snapshot.players){if(p.id===this.snapshot.you||p.hidden||Math.hypot(p.x-s.x,p.z-s.z)>45)continue;const v=remoteAt(this.tracks.get(p.id),now,true)??p,sy=Math.max(.25,Math.min(1,v.bodyHeight/1.7))*(p.hp<=0?.28:1),speed=p.hp>0?Math.hypot(v.vx??0,v.vz??0):0,axes=basis(Math.sin(v.steps*5)*Math.min(.06,speed*.01),Math.PI+v.yaw,0),matrix=new Float32Array([...axes.flatMap((a,i)=>[...a.map(n=>n*(i===1?sy:1)),0]),v.x,v.y,v.z,1]);
 out.push({group:3,matrix,root:[v.x,v.y+1,v.z],skinName:'player',skin:{name:'player',root:matrix,floor:v.grounded?v.y:null,state:{speed,steps:v.steps,bodyHeight:v.bodyHeight,carried:p.carry===null?-1:0}}});if(p.carry!==null){const x=v.x-Math.sin(v.yaw)*.55,z=v.z-Math.cos(v.yaw)*.55,m=new Float32Array([...basis(0,v.yaw,0).flatMap(a=>[...a.map(n=>n*.46),0]),x,v.y+.95*sy,z,1]);out.push({group:2,prop:true,matrix:m,root:[x,v.y+1,z]});}}
 return out;}
}
export async function enterXCoop(){
 const $=s=>document.querySelector(s),box=$('#xLobby'),notice=$('#xLobbyNotice'),roster=$('#xLobbyRoster'),controls=$('#xLobbyControls'),start=$('#xLobbyStart'),join=$('#xJoin'),create=$('#xCreate'),leave=$('#xLobbyLeave'),code=$('#xRoomCode'),invite=$('#xInvite'),nick=$('#xNickname'),retry=$('#xReconnect');
 let client=null,busy=false,finished=false,production=false;box.hidden=false;create.disabled=join.disabled=retry.disabled=true;
 try{const {value}=await api({op:'config'});production=value.production===true;$('#xLobbyMode').textContent=production?'운영자 제한 베타 · 방장 인증 후 팀원 참가':'테스트 전용 · 본섭 방과 분리';invite.parentElement.hidden=production;create.disabled=join.disabled=retry.disabled=false;}catch(e){notice.textContent=e.message;return await new Promise(()=>{});}try{nick.value=localStorage.getItem('gdg.nickname')??'';}catch{}
 let saved=readSession();retry.hidden=!saved;
 return await new Promise(resolve=>{
 function show(s){$('#xLobbyRoom').textContent=s.room;roster.replaceChildren(...s.players.map(p=>{const row=document.createElement('p');row.textContent=(p.id===s.host?'♛ ':'')+p.name+(p.id===s.you?' (나)':'')+' · '+(p.ready?'준비 완료':'대기');return row;}));start.hidden=s.host!==s.you;start.disabled=s.players.length<2;notice.textContent='접속 '+s.players.length+' / 4 · '+s.phase;
 if(!finished&&(s.phase==='loading'||s.phase==='playing')){finished=true;box.hidden=true;client.onSnapshot=null;resolve(client);}else if(!['lobby','loading','playing'].includes(s.phase)){notice.textContent='종료된 방입니다. 퇴장 후 다시 참가하세요.';}}
 async function connect(op){if(busy||client)return;busy=true;create.disabled=join.disabled=retry.disabled=true;notice.textContent='연결 중…';try{const body=op==='reconnect'?{op:'status',room:saved.room,token:saved.token}:op==='create'?{op,nickname:nick.value,invite:invite.value,key:deviceKey()}:{op:'join',room:code.value.trim().toUpperCase(),nickname:nick.value};const {value}=await api(body);client=new XCoopClient(value.snapshot.room,value.token??saved?.token,invite.value,value.snapshot);if(op==='reconnect'&&value.snapshot.phase==='playing')client.stop();saveSession({room:client.room,token:client.token});controls.hidden=true;$('#xLobbyInside').hidden=false;client.onError=e=>{notice.textContent=e.message;};client.onClosed=()=>{client=null;saved=null;retry.hidden=true;controls.hidden=false;$('#xLobbyInside').hidden=true;notice.textContent='방 연결 종료';};client.onSnapshot=show;show(client.snapshot);void client.run();}catch(e){notice.textContent=e.message;}finally{busy=false;create.disabled=join.disabled=retry.disabled=false;}}
 create.onclick=()=>connect('create');join.onclick=()=>connect('join');retry.onclick=()=>connect('reconnect');
 start.onclick=async()=>{if(!client)return;start.disabled=true;try{client.invite=invite.value;await client.action('start');}catch(e){notice.textContent=e.message;start.disabled=false;}};
 leave.onclick=async()=>{if(!client)return;try{await client.action('leave');client=null;saved=null;retry.hidden=true;controls.hidden=false;$('#xLobbyInside').hidden=true;notice.textContent='퇴장 완료';}catch(e){notice.textContent=e.message;}};
 $('#xCopyRoom').onclick=async()=>{try{await navigator.clipboard.writeText(client.room);notice.textContent='방 코드 복사 완료';}catch{notice.textContent='방 코드: '+client.room;}};
 });
}
