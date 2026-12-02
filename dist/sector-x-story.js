// Local story director. No network, no game-state writes or input locks.
export const STORY=Object.freeze({
 intro:[
  {who:'GDG / 야간 관제',line:'어서 오세요, 야간 근무자님. 오늘도 안전하고 즐거운 배송 되시길 바랍니다.',seconds:4.6},
  {who:'GDG / 야간 관제',line:'화물은 1층 A 또는 3층 B에 내려놓으세요. 총 70개만 처리하면 칼퇴근입니다!',seconds:4.8},
  {who:'GDG / 야간 관제',line:'중앙의 설비에서 소리가 나더라도 정상입니다. 당사는 직원의 안전을 최우선으로 생각합니다.',seconds:5.2},
  {who:'GDG / 야간 관제',line:'아, 혹시 누군가 이름을 부르면 대답하지 마세요. 그럼 좋은 근무 되십시오.',seconds:5}
 ],
 10:[{who:'GDG / 야간 관제',line:'열 번째 화물 검수 완료. 우수한 실적입니다. ...근무자 수가 한 명 늘어난 것 같은데요?',seconds:5}],
  20:[{who:'GDG / 비상 관제',line:'중앙 설비 가동. 검수 대상이 화물에서 직원으로 변경되었습니다.',seconds:4.2},{who:'??? / 검수관',line:'어서 와. 네 이름도 명단에 있더구나. 숨소리까지 하나도 빠짐없이 검수해 주마.',seconds:5},{who:'??? / 검수관',line:'도망쳐 봐. 발소리가 멎는 순간, 네가 어디 숨었는지 알 테니까.',seconds:4.6}],
  35:[{who:'??? / 검수관',line:'아직 살아 있네. 네 비명도 배송 목록에 넣어 줄까? 퇴근은 내가 허락한다.',seconds:5}],
  50:[{who:'GDG / 신호 손실',line:'오류. 오류. 검수관의 인체 분류 코드가 삭제되었습니다. 즉시—',seconds:3.6},{who:'■■■ / 각성체',line:'네 뼈가 부서지는 소리로 이 창고를 채워 주마. 죽는 것조차 네 마음대로 못 해.',seconds:5},{who:'■■■ / 각성체',line:'살아 있는 채로 상자에 담아 줄게. 네가 비명을 지를 때마다 송장을 한 장씩 붙여 주지.',seconds:5.5}],
  60:[{who:'■■■ / 각성체',line:'열 개 남았다고? 네가 마지막 화물이 되는 순간까지, 이 문은 절대로 열리지 않는다.',seconds:5}],
  70:[{who:'GDG / 야간 관제',line:'배송 완료. 생존 인원 확인. ...금일 근무를 종료합니다. 뒤돌아보지 마십시오.',seconds:5}]
});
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
