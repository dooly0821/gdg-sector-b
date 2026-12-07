import {spawnSync} from 'node:child_process';
const run=(script,env={})=>{const r=spawnSync(process.execPath,['scripts/'+script+'.mjs'],{env:{...process.env,...env},stdio:'inherit',timeout:180000});if(r.error||r.status!==0){console.error('FAIL CF QA',script,r.error?.message??r.status);process.exit(1);}};
for(const [n,level] of [[2,'normal'],[3,'hard'],[4,'hell']])run('check-cloudflare-mixed-session',{QA_PLAYERS:String(n),QA_LEVEL:level});
for(const script of ['check-sector-x-coop','check-sector-x-movement-sync','check-sector-x-loss-recovery','check-sector-x-beta-access'])run(script);
console.log('PASS CF QA extended wire simulation and unchanged boss-engine regression (not boss transport)');
