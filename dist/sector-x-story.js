// Local story director. No network, no game-state writes or input locks.
export const STORY=Object.freeze({
 intro:[
  {who:'GDG / 야간 관제',line:'현장에 도착하신 분들, 무전 확인됐습니다. 오늘 야간 작업은 여러분이 맡게 됩니다.',seconds:5},
  {who:'GDG / 야간 관제',line:'1층 A, 3층 B에 화물을 내려놓으세요. 일흔 개가 확인되면 출입문을 열겠습니다.',seconds:5},
  {who:'GDG / 야간 관제',line:'창고가 많이 어둡습니다. 서로 위치 확인하시고, 다치신 분이 있으면 바로 알려 주세요.',seconds:5},
  {who:'GDG / 야간 관제',line:'중앙 설비는 가동 중지 상태입니다. 소음이 들려도 가까이 가지 마십시오. ...이상입니다.',seconds:5.3}
 ],
 10:[
  {who:'GDG / 야간 관제',line:'잠시만요. 중앙에서 움직임이 감지됩니다. 혹시 그쪽에 계신 분 있습니까?',seconds:4.6}
 ],
  20:[
  {who:'GDG / 야간 관제',line:'현장 인원 전원, 중앙에서 떨어지세요. 저건 설비가 아닙니다.',seconds:3.9},
  {who:'검수관',line:'이번에는 몇 명이 왔지?',seconds:3.4},
  {who:'검수관',line:'지난번 직원들은 아직 저 상자 안에 있어.',seconds:4.3}
 ],
  35:[
  {who:'검수관',line:'뛰지 마. 다리부터 부러뜨리게 되잖아.',seconds:4.6}
 ],
  50:[
  {who:'GDG / 야간 관제',line:'뒤로 물러나세요. 저 안에 사람이... 잠깐, 사람이 너무 많습니다.',seconds:3.8},
  {who:'■■■ / 수신 불명',line:'죽어'.repeat(72),seconds:4.8,rate:105,burst:true},
  {who:'■■■ / 수신 불명',line:'잘 들어. 이건 내 목소리가 아니야.',seconds:4.5},
  {who:'■■■ / 수신 불명',line:'턱이 부서져도 숨은 쉬더라. 그때부터는 소리도 제대로 못 내.',seconds:5},
  {who:'■■■ / 수신 불명',line:'살아 있을 때 담아야 해. 죽은 건 금방 식어.',seconds:4}
 ],
  60:[
  {who:'■■■ / 수신 불명',line:'한 명씩 죽일 거야. 나머지는 지켜보게 하고.',seconds:4.3}
 ],
  70:[
  {who:'GDG / 야간 관제',line:'일흔 개 확인했습니다. 출입문 개방합니다. ...나오시는 분들은 한 분씩 얼굴을 보여 주세요.',seconds:5.6}
 ]
});
export const THREAT_LINES=Object.freeze({
 1:['눈 마주쳤지. 이제 네 얼굴 기억했어.','가만히 있어. 얼굴 좀 보게.','살려 달라고 하던 사람도 있었어.'],
 2:['눈 감지 마. 죽을 때 어떤 표정을 짓는지 보고 싶어.','심장 뛰는 소리가 들려.','이번에는 네 목소리를 기억해 둘게.']
});
export function cueThreatLine(s,form,count,time){
 if(!count||s.current||s.queue.length||time<(s.threatLineNext??0))return false;
 const key='threat-'+form+'-'+count;if(s.seen.has(key))return false;
 s.seen.add(key);s.threatLineNext=time+19;
 const lines=THREAT_LINES[form];s.queue.push({key:String(form===2?50:20),who:form===2?'■■■ / 수신 불명':'검수관',line:lines[(count-1)%lines.length],seconds:3.8});return true;
}
export function newStory(){return {seen:new Set(),queue:[],current:null,age:0};}
export function cueStory(s,key,priority=false){
 key=String(key);if(s.seen.has(key)||!STORY[key])return false;
 s.seen.add(key);
 if(priority){s.queue=[];s.current=null;s.age=0;}
 s.queue.push(...STORY[key].map(row=>({...row,key})));return true;
}
export function stepStory(s,dt,delivered,started,dead=false){
 if(dead){s.queue=[];s.current=null;s.age=0;return null;}
 if(!started)return null;
 if(!s.seen.has('intro')){
  if(delivered===0)cueStory(s,'intro');else s.seen.add('intro');
 }
 // Mark skipped milestones when using test shortcuts; latest threshold wins.
 const reached=[10,20,35,50,60,70].filter(n=>delivered>=n&&!s.seen.has(String(n)));
 if(reached.length){const n=reached[reached.length-1];for(const k of reached.slice(0,-1))s.seen.add(String(k));cueStory(s,n,n>=20);}
 if(!s.current){s.current=s.queue.shift()??null;s.age=0;}
 if(s.current){s.age+=Math.max(0,Math.min(.1,dt));if(s.age>=s.current.seconds){s.current=s.queue.shift()??null;s.age=0;}}
 return s.current?{...s.current,age:s.age}:null;
}
