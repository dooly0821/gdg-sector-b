// Transform approved GLB cells once per authoritative pose. Keep centers packed
// and only allocate collision boxes when a nearby player can actually query them.
const CELL=4,EMPTY=Object.freeze([]);
export function buildXBodyIndex(cells,motion){
 const root=motion?.root,bones=motion?.contactBones??motion?.bones;if(!root||!bones)return null;
 const scale=Math.hypot(root[0],root[2]);if(scale<.1)return null;
 const h=.94*scale,buckets=new Map(),centers=new Float64Array(cells.length*3);
 for(let n=0;n<cells.length;n++){const c=cells[n];let x=0,y=0,z=0;
  for(let i=0;i<4;i++){const w=c.weights[i];if(w<.0001)continue;const k=c.joints[i]*16;x+=w*(bones[k]*c.x+bones[k+4]*c.y+bones[k+8]*c.z+bones[k+12]);y+=w*(bones[k+1]*c.x+bones[k+5]*c.y+bones[k+9]*c.z+bones[k+13]);z+=w*(bones[k+2]*c.x+bones[k+6]*c.y+bones[k+10]*c.z+bones[k+14]);}
  const wx=root[0]*x+root[4]*y+root[8]*z+root[12],wy=root[1]*x+root[5]*y+root[9]*z+root[13],wz=root[2]*x+root[6]*y+root[10]*z+root[14],offset=n*3;
  centers[offset]=wx;centers[offset+1]=wy;centers[offset+2]=wz;
  const bx=Math.floor(wx/CELL),bz=Math.floor(wz/CELL);
  let row=buckets.get(bx);if(!row)buckets.set(bx,row=new Map());
  let bucket=row.get(bz);if(!bucket)row.set(bz,bucket=[]);bucket.push(offset);
 }return {buckets,centers,h};
}
export function queryXBody(index,p){
 if(!index)return [];
 const {buckets,centers,h}=index,out=[],r=3.5+h;
 const x0=p.x-3.5,x1=p.x+3.5,z0=p.z-3.5,z1=p.z+3.5,y0=p.y-.5,y1=p.y+(p.bodyHeight??1.7)+2;
 const endX=Math.floor((p.x+r)/CELL),startZ=Math.floor((p.z-r)/CELL),endZ=Math.floor((p.z+r)/CELL);
 for(let x=Math.floor((p.x-r)/CELL);x<=endX;x++){
  const row=buckets.get(x);if(!row)continue;
  for(let z=startZ;z<=endZ;z++)for(const i of row.get(z)??EMPTY){
   const wx=centers[i],wy=centers[i+1],wz=centers[i+2];
   if(wx+h<x0||wx-h>x1||wz+h<z0||wz-h>z1||wy+h<y0||wy-h>y1)continue;
   out.push([wx-h,wz-h,wx+h,wz+h,wy-h,wy+h,'boss-body']);
  }
 }
 return out;
}
