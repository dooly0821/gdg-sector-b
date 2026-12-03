// Fixed-size, anonymous histograms. No identifiers, samples, or event payloads.
const edges=[1,2,4,8,16,25,40,60,85,120,180,250,350,500,750,1000,1500,3000,5000];
const labels=new Set('requestMs syncGetMs syncCasMs queueWaitMs queueDepth retries conflicts leaseBusy queueRejected errors snapshotGapMs actionAckMs frameMs largeCorrections'.split(' '));
export function createQaMetrics(){
 const data=new Map();
 return {
  add(scope,key,value){
   if((scope!=='standard'&&scope!=='boss')||!labels.has(key)||!Number.isFinite(value)||value<0)return;
   const id=scope+'.'+key;let d=data.get(id);if(!d)data.set(id,d={count:0,bins:new Uint32Array(edges.length+1)});
   if(d.count>=50000)return;
   const i=edges.findIndex(n=>value<=n);d.bins[i<0?edges.length:i]++;d.count++;
  },
  snapshot(){const out={};for(const [id,d] of data){const q=p=>{let n=0;for(let i=0;i<d.bins.length;i++){n+=d.bins[i];if(n>=Math.ceil(d.count*p))return edges[i]??null;}return null;};out[id]={count:d.count,p50Upper:q(.5),p95Upper:q(.95),p99Upper:q(.99),overflow:d.bins.at(-1)};}return out;},
  reset(){data.clear();}
 };
}
// Explicit development opt-in. Deployed origins cannot record browser metrics.
export const browserQa=typeof location!=='undefined'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&new URLSearchParams(location.search).get('gdgQa')==='1'?createQaMetrics():null;
if(browserQa)Object.defineProperty(globalThis,'gdgQaMetrics',{value:Object.freeze({snapshot:browserQa.snapshot,reset:browserQa.reset}),configurable:true});
// Bounded numeric sequence references are ephemeral and never exported.
export function qaAck(scope){
 if(!browserQa)return null;
 const pending=new Map();
 return {
  sent(seq){if(pending.size>=64)pending.delete(pending.keys().next().value);pending.set(seq,performance.now());},
  accepted(seq){if(!Number.isFinite(seq))return;const now=performance.now();for(const [n,at] of pending)if(n<=seq){browserQa.add(scope,'actionAckMs',now-at);pending.delete(n);}},
  clear(){pending.clear();}
 };
}
