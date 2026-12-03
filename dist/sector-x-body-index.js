// Transform approved GLB cells once for each authoritative pose, then query the local spatial buckets.
const CELL=4;
export function buildXBodyIndex(cells,motion){
 const root=motion?.root,bones=motion?.contactBones??motion?.bones;if(!root||!bones)return null;
 const scale=Math.hypot(root[0],root[2]);if(scale<.1)return null;const h=.94*scale,buckets=new Map();
 for(const c of cells){let x=0,y=0,z=0;
  for(let i=0;i<4;i++){const w=c.weights[i];if(w<.0001)continue;const k=c.joints[i]*16;x+=w*(bones[k]*c.x+bones[k+4]*c.y+bones[k+8]*c.z+bones[k+12]);y+=w*(bones[k+1]*c.x+bones[k+5]*c.y+bones[k+9]*c.z+bones[k+13]);z+=w*(bones[k+2]*c.x+bones[k+6]*c.y+bones[k+10]*c.z+bones[k+14]);}
  const wx=root[0]*x+root[4]*y+root[8]*z+root[12],wy=root[1]*x+root[5]*y+root[9]*z+root[13],wz=root[2]*x+root[6]*y+root[10]*z+root[14],b=[wx-h,wz-h,wx+h,wz+h,wy-h,wy+h,'boss-body'];
  const key=Math.floor(wx/CELL)+','+Math.floor(wz/CELL);let bucket=buckets.get(key);if(!bucket)buckets.set(key,bucket=[]);bucket.push(b);
 }return {buckets,h};
}
export function queryXBody(index,p){
 if(!index)return [];const out=[],r=3.5+index.h;
 for(let x=Math.floor((p.x-r)/CELL);x<=Math.floor((p.x+r)/CELL);x++)for(let z=Math.floor((p.z-r)/CELL);z<=Math.floor((p.z+r)/CELL);z++)for(const b of index.buckets.get(x+','+z)??[]){if(b[2]<p.x-3.5||b[0]>p.x+3.5||b[3]<p.z-3.5||b[1]>p.z+3.5||b[5]<p.y-.5||b[4]>p.y+(p.bodyHeight??1.7)+2)continue;out.push(b);}
 return out;
}
