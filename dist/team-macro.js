// Shared fixed vocabulary. Only a small integer and expiry are persisted.
export const MACROS=Object.freeze(['도움도움','HELP HELP','야매때','떼이이잉','런!','돔황쳐!!','뿌릿!','여기야!']);
export const MACRO_MS=3000,MACRO_COOLDOWN=1200;
export function macroId(code){const m=/^Digit([1-8])$/.exec(code);return m?Number(m[1])-1:-1;}
export function validMacro(id){return Number.isInteger(id)&&id>=0&&id<MACROS.length;}
export function acceptMacro(p,raw,now){
 if(!Array.isArray(raw)||raw.length!==2)return;
 const [seq,id]=raw;if(!Number.isSafeInteger(seq)||seq<1||seq<=(p.macroAck??0)||!validMacro(id))return;
 p.macroAck=seq;
 if(p.macro&&now<p.macro[1]-MACRO_MS+MACRO_COOLDOWN)return;
 p.macro=[id,now+MACRO_MS];
}
export function pruneMacros(players,now){for(const p of Object.values(players))if(p.macro&&p.macro[1]<=now)delete p.macro;}
export function publicMacro(p,now){return p.macro&&p.macro[1]>now&&validMacro(p.macro[0])?{macro:p.macro}:{};}
export function queueMacro(client,id,now){
 if(!validMacro(id)||client.snapshot?.phase!=='playing'||now<(client.macroNext??0))return false;
 client.macroNext=now+MACRO_COOLDOWN;
 client.macroSeq=Math.max(client.macroSeq??0,client.snapshot.macroAck??0)+1;
 client.pendingMacro=[client.macroSeq,id];client.macroDeadline=now+MACRO_MS;return true;
}
export function pendingMacro(client,now){if(!client.pendingMacro)return {};if(now>=client.macroDeadline||client.pendingMacro[0]<=(client.snapshot?.macroAck??0)){client.pendingMacro=null;return {};}return {macro:client.pendingMacro};}
export function createMacroOverlay(host){
 const nodes=new Map();
 function clear(){for(const node of nodes.values())node.remove();nodes.clear();}
 function update(snap,received,renderer,pose,now){
  if(!snap||snap.phase!=='playing'||!renderer){if(nodes.size)clear();return;}
  if(!nodes.size&&!snap.players?.some(p=>p.macro))return;
  const time=snap.serverTime+Math.max(0,now-received),seen=new Set();
  for(const p of snap.players??[]){
   const m=p.macro;if(p.id===snap.you||!m||!validMacro(m[0])||m[1]<=time)continue;
   const v=pose(p)??p,clip=renderer.project([v.x,v.y+(p.failed||p.hp===0?.9:(v.bodyHeight??1.7)+.35),v.z]);
   if(!clip||Math.abs(clip[0])>1||Math.abs(clip[1])>1)continue;
   seen.add(p.id);let node=nodes.get(p.id);if(!node){node=document.createElement('div');node.className='gdg-macro-bubble';host.append(node);nodes.set(p.id,node);}
   const text=p.name+' · '+MACROS[m[0]];if(node.textContent!==text)node.textContent=text;
   node.style.transform='translate('+((clip[0]+1)*50/100*host.clientWidth)+'px,'+((1-clip[1])*50/100*host.clientHeight)+'px) translate(-50%,-100%)';
  }
  for(const [id,node] of nodes)if(!seen.has(id)){node.remove();nodes.delete(id);}
 }
 return {update,clear};
}
