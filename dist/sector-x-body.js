// Lightweight body proxies derived from uploaded GLB vertices. Cosmetic rig
// transforms are shared with render pose. Never use triangle-mesh rigid bodies.
const CELL=1.5, HALF=.94, R=.255;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function buildBodyCells(parts){
 const cells=new Map();
 for(const p of parts){for(let i=0;i<p.positions.length/3;i++){
  const k=i*3,j=i*4,x=p.positions[k],y=p.positions[k+1],z=p.positions[k+2];
  const key=[Math.floor(x/CELL),Math.floor(y/CELL),Math.floor(z/CELL)].join(':');
  if(!cells.has(key))cells.set(key,{x:(Math.floor(x/CELL)+.5)*CELL,y:(Math.floor(y/CELL)+.5)*CELL,z:(Math.floor(z/CELL)+.5)*CELL,joints:Array.from(p.joints.slice(j,j+4)),weights:Array.from(p.weights.slice(j,j+4))});
 }}
 return Array.from(cells.values());
}
export function nearbyBodyCells(cells,motion,p){
 const root=motion?.root,bones=motion?.bones;if(!root||!bones||!cells?.length)return [];
 // Root yaw and uniform scale; broad local prefilter includes rig displacement.
 const scale=Math.hypot(root[0],root[2]);if(scale<.1)return [];
 const dx=p.x-root[12],dz=p.z-root[14],lx=(root[0]*dx+root[2]*dz)/(scale*scale),lz=(root[8]*dx+root[10]*dz)/(scale*scale),ly=(p.y-root[13])/scale;
 const result=[];
 for(const c of cells){
  // Wider broad phase accommodates the larger arm swings and head lunges.
  if(Math.abs(c.x-lx)>23||Math.abs(c.z-lz)>23||Math.abs(c.y-ly)>23)continue;
  let x=0,y=0,z=0;
  for(let i=0;i<4;i++){const w=c.weights[i];if(w<.0001)continue;const k=c.joints[i]*16;
   x+=w*(bones[k]*c.x+bones[k+4]*c.y+bones[k+8]*c.z+bones[k+12]);
   y+=w*(bones[k+1]*c.x+bones[k+5]*c.y+bones[k+9]*c.z+bones[k+13]);
   z+=w*(bones[k+2]*c.x+bones[k+6]*c.y+bones[k+10]*c.z+bones[k+14]);
  }
  const wx=root[0]*x+root[4]*y+root[8]*z+root[12],wy=root[1]*x+root[5]*y+root[9]*z+root[13],wz=root[2]*x+root[6]*y+root[10]*z+root[14],h=HALF*scale;
  if(Math.abs(wx-p.x)>3.5+h||Math.abs(wz-p.z)>3.5+h||wy+h<p.y-.5||wy-h>p.y+(p.bodyHeight??1.7)+2)continue;
  result.push([wx-h,wz-h,wx+h,wz+h,wy-h,wy+h,'boss-body']);
 }
 return result;
}
export function bodyTouches(p,b,pad=0){
 if(p.y>=b[5]+pad||p.y+(p.bodyHeight??1.7)<=b[4]-pad)return false;
 const x=p.x-clamp(p.x,b[0],b[2]),z=p.z-clamp(p.z,b[1],b[3]);return Math.hypot(x,z)<R+pad;
}
// Cells that move onto a player are omitted only while intersecting; adjacent
// cells remain solid. This prevents the existing overlap solver from pushing
// a player through walls when the boss turns or grows.
export const solidBodyCells=(p,cells)=>cells.filter(b=>!bodyTouches(p,b,-.035));
export const touchingBody=(p,cells)=>cells.some(b=>bodyTouches(p,b,.065));
