// Capture requires current contact and a newly processed input sample.
// A contact detected before a delayed movement batch is never a queued kill.
export function confirmNetworkContact(player,actor,elapsed,contact,protectedHit=false){
 if(!contact||protectedHit){actor.netStrike=null;return false;}
 if(!Number.isSafeInteger(player.netMotionAck))return true;
 const prior=actor.netStrike,ack=player.netMotionAck,id=player.id,epoch=player.netMotionEpoch;
 if(!prior||prior.id!==id||prior.epoch!==epoch||elapsed-prior.time>.8||ack<prior.ack){
  actor.netStrike={id,epoch,ack,time:elapsed};return false;
 }
 return ack>prior.ack&&elapsed-prior.time>=.08;
}
