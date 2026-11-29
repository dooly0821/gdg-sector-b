import assert from 'node:assert/strict';
import {newShift} from '../dist/mission.js';
import {updateHaunt} from '../dist/haunt.js';
const dt=1/60,blocks=[],view=[0,0,-1];
for(const count of [1,2,4])for(const kind of [0,1,2,3])for(const state of ['alert','windup','charge']){
 const root=Object.assign(newShift(()=>.42),{x:0,y:0,z:12,yaw:0,elapsed:10,hauntDirector:{delay:1e6,bag:[]},haunt:[]});
 root.states.fill('DELIVERED');
 const actor={kind,x:0,z:10,yaw:0,phase:0,age:2,life:100,speed:2,timer:.35,state,pursuit:true,path:[[0,10],[0,14]],pathIndex:0,direction:1,aggression:1,warningHold:state==='charge',chargeTarget:[0,12]};
 root.haunt=[actor];root.signals={decoy:{id:'decoy:10',owner:'decoy',x:6,y:.3,z:10,start:10,until:12}};
 if(count>1){root.startCount=count;root.teamPlayers=Array.from({length:count},(_,i)=>({...root,id:'p'+i,x:i*.6,z:12,teamView:view,failed:i===count-1,haunt:undefined}));}
 const before=Math.hypot(actor.x-6,actor.z-10);
 for(let i=0;i<120;i++){root.elapsed+=dt;assert(!updateHaunt(root,blocks,view,dt,()=>.42));assert.equal(actor.state,'lure');assert(!actor.warningHold);}
 assert(Math.hypot(actor.x-6,actor.z-10)<before-1,'actor moves towards signal '+kind+' '+count+' '+state);
 assert(!root.failed&&!(root.teamPlayers??[]).slice(0,count-1).some(p=>p.failed));
 root.elapsed=14.2;updateHaunt(root,blocks,view,dt,()=>.42);assert.equal(actor.signalPoint,null);assert.notEqual(actor.state,'lure');
}
console.log('PASS lure interrupts close pursuit, windup and charge for all four creatures, solo/2/4 players; resumes after expiry');
