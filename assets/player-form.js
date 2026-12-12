'use strict';
const formDialog=$('formDialog');
let formTrigger='',formRequest=0;
function drawRecentForm(sample,field,limit){
 const node=$('formBody');node.replaceChildren();
 const summary=put(node,'div','formSummary','');
 put(summary,'strong','',sample.hits+' / '+sample.observed);
 put(summary,'span','','games reached the milestone');
 const games=[...sample.games].reverse(),height=98,step=260/games.length;
 const scale=height/Math.max(limit+1,...games.map(g=>g[field]??0));
 const plot=svg('svg',{viewBox:'0 0 280 140',role:'img','aria-label':sample.hits+' of '+sample.observed+' recorded appearances reached '+limit+' '+field+'. Exact values follow in Game log.'});
 const lineY=109-limit*scale;
 plot.append(svg('line',{x1:6,x2:274,y1:lineY,y2:lineY,class:'targetLine'}));
 for(const [i,g] of games.entries()){
  const value=g[field],x=10+step*(i+.5);
  if(value!=null&&value>0)plot.append(svg('rect',{x:x-step*.29,y:109-value*scale,width:step*.58,height:value*scale,rx:2,class:value>=limit?'formHit':'formMiss'}));
  plot.append(svg('text',{x,y:Math.max(10,103-(value||0)*scale),'text-anchor':'middle',class:'chartValue'},value??'—'));
  plot.append(svg('text',{x,y:125,'text-anchor':'middle',class:'chartOpponent'},g.opponent));
 }
 node.append(plot);
 put(node,'p','formCaption','Last '+games.length+' regular-season appearances before puck drop, oldest first. Dashed line marks the milestone.');
 const details=put(node,'details','gameLog','');put(details,'summary','','Game log');
 const table=put(details,'table','','');table.setAttribute('aria-label','Historical '+field+' by game');
 const head=put(put(table,'thead','',''),'tr','','');
 for(const title of ['Date','Opponent',field.charAt(0).toUpperCase()+field.slice(1)])put(head,'th','',title).scope='col';
 const body=put(table,'tbody','','');
 for(const g of sample.games){
  const tr=put(body,'tr','','');
  put(tr,'td','',new Date(g.day).toLocaleDateString([],{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'}));
  put(tr,'td','',g.opponent);put(tr,'td','number',g[field]??'—');
 }
 put(node,'p','formCaption','Source: ESPN game logs. Historical frequency describes this sample.');
}
async function openPlayerForm(button){
 const game=games.find(g=>g.id===button.dataset.game);
 const athlete=statsCache.get(game?.espn)?.players.find(p=>p.id===button.dataset.athlete);
 if(!game||!athlete)return;
 const field=button.dataset.stat,limit=Number(button.dataset.limit);
 formTrigger=button.dataset.form;const request=++formRequest;
 $('formTitle').textContent=athlete.name;
 $('formLine').textContent=athlete.team+' · '+limit+'+ '+field+' · '+gameName(game);
 $('formBody').textContent='Loading ESPN game log…';
 formDialog.showModal();
 animate(formDialog,{opacity:[.75,1],transform:['translateY(9px)','translateY(0)']},.18);
 const history=await getHistory(athlete,game);
 if(!formDialog.open||request!==formRequest)return;
 const sample=formSample(history.appearances,field,limit);
 if(sample.observed){drawRecentForm(sample,field,limit);return;}
 $('formBody').textContent=history.failed?'ESPN game history is temporarily unavailable.':'No recorded '+field+' in the available prior appearances.';
}
$('rows').addEventListener('click',e=>{
 const button=e.target.closest('button[data-form]');if(button)openPlayerForm(button);
});
$('formClose').onclick=()=>formDialog.close();
formDialog.addEventListener('click',event=>{
 if(event.target!==formDialog)return;
 const r=formDialog.getBoundingClientRect();
 if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)formDialog.close();
});
formDialog.addEventListener('close',()=>{
 ++formRequest;
 const target=Array.from($('rows').querySelectorAll('[data-form]')).find(b=>b.dataset.form===formTrigger);
 (target||$('all')).focus({preventScroll:true});
});
