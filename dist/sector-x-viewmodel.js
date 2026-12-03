// Sector X uses the original authored first-person GLBs; presentation only.
export function sectorXViewmodel(state, {carrying=null, flashlight=false, hidden=false, finished=false, hp=100, clock=0, models}={}) {
 const spectating=hp<=0||finished||hidden;
 const holding=carrying!==null&&carrying!==undefined;
 const canUseFlash=Boolean(flashlight&&models?.has(holding?'boxflashlight':'flashlight'));
 const name=holding?(canUseFlash?'boxflashlight':'boxcarry'):(canUseFlash?'flashlight':'empty');
 const available=Boolean(!spectating&&models?.has(name));
 const t=Number.isFinite(clock)?clock:0;
 const speed=Math.hypot(state.vx||0,state.vz||0);
 return {localCargo:holding&&!spectating&&!(available&&holding),pose:{
  spectating, hands:[], fp:available?{t,speed,holding,flash:canUseFlash?1:0,bob:[0,0,0],action:false,vault:false}:null,
  flashlight:!spectating&&flashlight?1:0,cargoGlow:0
 }};
}
