'use strict';
function parseOdds(data){
 if(!Array.isArray(data)||data.some(group=>!Array.isArray(group.events)))throw Error('feed');
 const games=new Map();
 for(const group of data)for(const e of group.events){
  if(e.type!=='GAMEEVENT'||!e.id||!Array.isArray(e.competitors)||games.has(e.id))continue;
  const home=e.competitors.find(t=>t.home),away=e.competitors.find(t=>!t.home);
  if(!away||!home)continue;
  const g={id:e.id,away:away.name,home:home.name,awayShort:away.shortName||away.name,homeShort:home.shortName||home.name,start:e.startTime,updated:e.lastModified,live:e.live===true,rows:[]};
  games.set(e.id,g);
  if(!['O','U'].includes(e.status))continue;
  for(const group of e.displayGroups||[])for(const m of group.markets||[]){
   if(m.status!=='O')continue;
   const label=m.description||'',pair=label.match(/^(.+?) Milestones - (.+)$/i);
   const scorer=group.description==='Goalscorers';
   if(!scorer&&(!pair||!['Shots on Goal','Points/Assists','Saves'].includes(group.description)))continue;
   for(const o of m.outcomes||[]){
    if(o.status!=='O'||!o.id||!o.price)continue;
    const american=String(o.price.american).replace(/^EVEN$/i,'+100'),decimal=Number(o.price.decimal);
    if(!/^[+-]?\d+$/.test(american)||Math.abs(Number(american))<100||!Number.isFinite(decimal)||decimal<=1)continue;
    const full=scorer?o.description:pair[2],person=String(full).match(/^(.+?)\s+\(([^()]+)\)$/);
    if(!person)continue;
    const market=scorer?(label==='Anytime Goalscorer'?'Anytime goalscorer':label):pair[1];
    const line=scorer?'Yes':String(o.description).replace(/^To (?:Record|Score) /i,'');
    g.rows.push({id:[e.id,m.id,o.id].join('/'),player:person[1],team:person[2],market,line,american,decimal,game:g.id});
   }
  }
  g.rows.sort((a,b)=>a.player.localeCompare(b.player)||a.market.localeCompare(b.market)||a.line.localeCompare(b.line,undefined,{numeric:true}));
 }
 return [...games.values()].sort((a,b)=>Number(b.live)-Number(a.live)||a.start-b.start);
}
