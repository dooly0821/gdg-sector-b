import {createScene} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
for(const level of ['normal','hard']){
 const [w]=createScene(level,1),[old]=createScene(level,2);
 const routes=upperRoutes(old.blocks);
 const blocks=w.blocks;
 const out=[];
 for(const y of [3.2,6.4,7.1,7.5,8]){
  const x0=-41.5,z0=-20.5,step=1,W=56,H=level==='hard'?122:98;
  const rows=[];
  for(let j=0;j<H;j++){let row='';for(let i=0;i<W;i++){const x=x0+i,z=z0+j;row+=x<-15&&z<-8.5?' ':blocks.some(b=>b[0]<x+1.25&&b[2]>x-1.25&&b[1]<z+1.25&&b[3]>z-1.25&&b[4]<y+2.05&&b[5]>y-.2)?'#':'.';}rows.push(row);}
  out.push({y,rows});
 }
 console.log('SURVEY '+JSON.stringify({level,routes,grids:out}));
}