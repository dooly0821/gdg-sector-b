// Progress is driven by actual resource milestones, not by a timer.
export function loadingProgress(previous,value){const n=Number(value);return Number.isFinite(n)?Math.max(previous,Math.min(100,Math.max(0,Math.round(n)))):previous;}
export function createSectorXLoading(doc=document){
 const get=id=>doc.getElementById(id),root=get('xLoading'),label=get('xLoadingLabel'),percent=get('xLoadingPercent'),bar=get('xLoadingProgress'),fill=bar.querySelector('i');let progress=0;
 const art=root.querySelector('img');const hideBrokenArt=()=>{art.hidden=true;};art.addEventListener('error',hideBrokenArt,{once:true});if(art.complete&&!art.naturalWidth)hideBrokenArt();
 function update(value,message){progress=loadingProgress(progress,value);label.textContent=message;percent.textContent=progress+'%';bar.setAttribute('aria-valuenow',String(progress));fill.style.width=progress+'%';}
 function fail(message){label.textContent='구역 준비 실패';get('xLoadingErrorText').textContent=message;get('xLoadingError').hidden=false;root.setAttribute('aria-busy','false');}
 function finish(){update(100,'구역 준비 완료');root.setAttribute('aria-busy','false');root.hidden=true;doc.body.classList.remove('xBoot');}
 return {update,fail,finish};
}
