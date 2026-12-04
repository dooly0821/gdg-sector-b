import assert from 'node:assert/strict';
import {indexBlocks,segmentFree} from '../dist/haunt-navigation.js';
import {HUNT_PROFILE,huntProfile,spawnCadence,observePlayer,pursueVisible,lostTrail,searchExpired,hellSweep,rememberSweep} from '../dist/haunt-tactics.js';
import {teamDifficulty,updateHaunt} from '../dist/haunt.js';
const nav=indexBlocks([]),body={r:.35,y:0,h:1.8},seen={x:0,z:8,y:0,vx:9,vz:0},normal={level:'normal',count:1,escape:23,memory:3.2},hell={...normal,level:'hell'};
for(const level of ['easy','normal','hard','hell'])for(let count=1;count<=4;count++){
 const interval=teamDifficulty(count,level).interval;
 for(const old of [8*.78,interval,3,5,interval+6,interval+12]){
  assert.ok(Math.abs(old/spawnCadence(old,level)-(level==='hell'?.9:1))<1e-12);
 }
 const root={x:0,y:0,z:0,haunt:[],elapsed:0,difficultyLevel:level};
 updateHaunt(root,[],[0,0,-1],0,()=>.5);
 const base={easy:1.25,normal:1,hard:.8,hell:.78}[level];
 assert.ok(Math.abs(root.hauntDirector.delay-10*base/(level==='hell'?.9:1))<1e-12);
}
for(let kind=0;kind<4;kind++){
 const a={kind,x:0,z:4},b={...a},p0=huntProfile(kind,'normal'),ph=huntProfile(kind,'hell');
 assert.equal(p0,HUNT_PROFILE[kind]);assert.equal(huntProfile(kind,'hard'),p0);assert.equal(huntProfile(kind,'easy'),p0);
 assert.equal(ph.speed,p0.speed);
 observePlayer(a,seen);observePlayer(b,seen);
 const old=pursueVisible(a,seen,nav,body,1/60,p0),next=pursueVisible(b,seen,nav,body,1/60,ph);
 assert.ok(next[0]>old[0]);assert.ok(lostTrail(b,nav,body,ph)[0]>lostTrail(a,nav,body,p0)[0]);
 const wall=indexBlocks([[.25,5,.85,12,0,5]]);const trapped={...b,predictDelay:0};
 assert.deepEqual(pursueVisible(trapped,seen,wall,body,1/60,ph),[0,8]);
 assert.ok(searchExpired({kind,lost:p0.memory+.1},normal,50));assert.ok(!searchExpired({kind,lost:p0.memory+.1},hell,50));
 assert.ok(searchExpired({kind,lost:ph.memory+.1},hell,8));
}
const actor={x:0,z:7,observedVelocity:[7,0]},center=[0,8],bounds=()=>true;
const point=hellSweep(actor,nav,body,center,bounds);assert.deepEqual(point,[3.25,8]);
rememberSweep(actor,point);assert.notDeepEqual(hellSweep(actor,nav,body,center,bounds),point);
const blocked=indexBlocks([[1,4,1.5,12,0,3]]);
const avoid=hellSweep(actor,blocked,body,center,bounds);assert.ok(avoid&&segmentFree(blocked,[actor.x,actor.z],avoid,body,.025)&&avoid[0]<1);
console.log('PASS: Hell only, solo and 2–4 player spawn delay -10% nominal rate; stronger four ghost profiles, wall-safe lead, bounded memory and distinct reachable sweeps');
