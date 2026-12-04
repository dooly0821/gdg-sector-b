// Preset slots with browser-local customization. Only the latest active phrase travels with room sync.
export const MACROS=Object.freeze(['도움도움','HELP HELP','야매때','떼이이잉','런!','돔황쳐!!','뿌릿!','여기야!']);
export const MACRO_MS=3000,MACRO_COOLDOWN=500;
export function macroId(code){const m=/^Digit([1-8])$/.exec(code);return m?Number(m[1])-1:-1;}
export function validMacro(id){return Number.isInteger(id)&&id>=0&&id<MACROS.length;}
const STORAGE_KEY='gdg.team-macro.v1',MAX_CHARS=24;
export function normalizeMacro(value){
 if(typeof value!=='string'||value.length>96)return null;
 const text=value.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim();
 return text&&Array.from(text).length<=MAX_CHARS?text:null;
}
export function loadMacroSlots(storage){
 try{const raw=JSON.parse((storage??globalThis.localStorage)?.getItem(STORAGE_KEY)??'null');return MACROS.map((v,i)=>normalizeMacro(raw?.[i])??v);}catch{return [...MACROS];}
}
let localSlots;
export function macroText(id){return (localSlots??=loadMacroSlots())[id]??'';}
export function saveMacroSlots(values,storage){
 localSlots=MACROS.map((v,i)=>normalizeMacro(values?.[i])??v);
 try{(storage??globalThis.localStorage)?.setItem(STORAGE_KEY,JSON.stringify(localSlots));}catch{}
 return [...localSlots];
}
export function refreshMacroHint(node){if(node)node.textContent=MACROS.map((_,i)=>(i+1)+' '+macroText(i)).join(' · ');}
export function mountMacroSettings(host,onSave=()=>{}){
 const form=document.createElement('section');form.className='gdg-macro-settings';
 const title=document.createElement('h3');title.textContent='팀 매크로 설정';form.append(title);
 const help=document.createElement('small');help.textContent='숫자키 1~8 · 문구 최대 24자 · 이 브라우저에만 저장';form.append(help);
 const fields=document.createElement('div');fields.className='gdg-macro-fields';const inputs=MACROS.map((v,i)=>{
  const label=document.createElement('label'),input=document.createElement('input');label.append(String(i+1)+'번 ');input.type='text';input.maxLength=48;input.value=macroText(i);input.placeholder=v;input.autocomplete='off';input.setAttribute('aria-label','매크로 '+(i+1)+'번');label.append(input);fields.append(label);return input;
 });form.append(fields);
 const save=document.createElement('button'),reset=document.createElement('button'),status=document.createElement('small');
 save.type=reset.type='button';save.textContent='매크로 저장';reset.textContent='기본값 복원';status.setAttribute('role','status');
 function commit(values){const saved=saveMacroSlots(values);inputs.forEach((input,i)=>input.value=saved[i]);status.textContent='저장됨';onSave();}
 save.onclick=()=>{if(inputs.some(i=>i.value.trim()&&!normalizeMacro(i.value))){status.textContent='문구는 최대 24자입니다.';return;}commit(inputs.map(i=>i.value));};
 reset.onclick=()=>commit(MACROS);
 form.append(save,reset,status);host.append(form);return form;
}
export function acceptMacro(p,raw,now){
 if(!Array.isArray(raw)||![2,3].includes(raw.length))return;
 const [seq,id,custom]=raw;if(!Number.isSafeInteger(seq)||seq<1||seq<=(p.macroAck??0)||!validMacro(id))return;
 const phrase=raw.length===3?normalizeMacro(custom):null;if(raw.length===3&&!phrase)return;
 p.macroAck=seq;
 if(p.macro&&now<p.macro[1]-MACRO_MS+MACRO_COOLDOWN)return;
 p.macro=[id,now+MACRO_MS,...(phrase&&phrase!==MACROS[id]?[phrase]:[])];
}
export function pruneMacros(players,now){for(const p of Object.values(players))if(p.macro&&p.macro[1]<=now)delete p.macro;}
export function publicMacro(p,now){return p.macro&&p.macro[1]>now&&validMacro(p.macro[0])?{macro:p.macro}:{};}
export function queueMacro(client,id,now){
 if(!validMacro(id)||client.snapshot?.phase!=='playing'||now<(client.macroNext??0))return false;
 client.macroNext=now+MACRO_COOLDOWN;
 client.macroSeq=Math.max(client.macroSeq??0,client.snapshot.macroAck??0)+1;
 const phrase=macroText(id);client.pendingMacro=[client.macroSeq,id,...(phrase!==MACROS[id]?[phrase]:[])];client.macroDeadline=now+MACRO_MS;return true;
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
   const text=p.name+' · '+(normalizeMacro(m[2])??MACROS[m[0]]);if(node.textContent!==text)node.textContent=text;
   node.style.transform='translate('+((clip[0]+1)*50/100*host.clientWidth)+'px,'+((1-clip[1])*50/100*host.clientHeight)+'px) translate(-50%,-100%)';
  }
  for(const [id,node] of nodes)if(!seen.has(id)){node.remove();nodes.delete(id);}
 }
 return {update,clear};
}
