import {createQaMetrics} from '../dist/qa-net-metrics.js';
// Disabled on production and preview; only the isolated local harness opts in.
export const serverQa=process.env.GDG_QA_METRICS==='1'&&!process.env.VERCEL&&!process.env.VERCEL_ENV?createQaMetrics():null;
export async function qaTimed(scope,metric,work){
 const start=performance.now();try{return await work();}finally{serverQa.add(scope,metric,performance.now()-start);}
}
