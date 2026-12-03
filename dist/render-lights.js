// Keep the original distance and stable order, with only eight ranked slots.
// Each renderer reuses its own uniform and scratch buffers.
export function lightBuffers(){
 return {indices:new Int32Array(8),scores:new Float64Array(8),positions:new Float32Array(24),red:new Float32Array(8),pulse:new Float32Array(8)};
}
export function selectRenderLights(lights,eye,gridPower,out){
 const {indices,scores,positions,red,pulse}=out,penalty=1-(gridPower??1);
 let count=0;
 for(let i=0;i<lights.length;i++){
  const l=lights[i],score=Math.hypot(l[0]-eye[0],l[2]-eye[2])+penalty*(l[3]?0:16);
  if(count===8&&score>=scores[7])continue;
  let j=Math.min(count,7);
  while(j>0&&score<scores[j-1]){scores[j]=scores[j-1];indices[j]=indices[j-1];j--;}
  scores[j]=score;indices[j]=i;count=Math.min(count+1,8);
 }
 for(let i=0;i<8;i++){
  const l=i<count?lights[indices[i]]:null,k=i*3;
  positions[k]=l?l[0]:0;positions[k+1]=l?l[1]:10000;positions[k+2]=l?l[2]:0;
  red[i]=l?.[3]??0;pulse[i]=l?.[4]??1;
 }
 return out;
}
