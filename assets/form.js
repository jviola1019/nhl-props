'use strict';

// Read completed appearances before this matchup. ESPN groups can repeat an event.
function priorAppearances(log,game){
 const statNames=['goals','points','assists'],indices=statNames.map(name=>log.names.indexOf(name));
 const ice=log.names.indexOf('timeOnIcePerGame'),records=new Map();
 for(const season of log.seasonTypes||[]){
  if(!/regular season/i.test(season.displayName))continue;
  for(const group of season.categories||[])for(const row of group.events||[]){
   const event=log.events?.[row.eventId],day=Date.parse(event?.gameDate);
   if(event?.leagueAbbreviation!=='NHL'||!['W','L','OTL','SOL','OTW','SOW'].includes(event.gameResult))continue;
   if(!(day<game.start)||String(row.eventId)===game.espn||!(seconds(row.stats?.[ice])>0))continue;
   const gameStats={day,opponent:event.opponent?.abbreviation||'—'};
   for(const [i,name] of statNames.entries()){
    const raw=row.stats[indices[i]],value=Number(raw);
    gameStats[name]=raw!=null&&String(raw).trim()!==''&&Number.isInteger(value)&&value>=0?value:null;
   }
   records.set(String(row.eventId),gameStats);
  }
 }
 return [...records.values()].sort((a,b)=>b.day-a.day);
}
const historyRequests=new Map();
async function getHistory(player,game){
 const key=player.id+'-'+game.espn,existing=histories.get(key);
 if(existing&&Date.now()-existing.checked<(existing.appearances?.length?21600000:120000))return existing;
 if(historyRequests.has(key))return historyRequests.get(key);
 const request=(async()=>{
  let result={checked:Date.now(),appearances:[],games:0,goals:0};
  try{
   const log=await fetchJSON('https://site.web.api.espn.com/apis/common/v3/sports/hockey/nhl/athletes/'+encodeURIComponent(player.id)+'/gamelog');
   const appearances=priorAppearances(log,game);
   const sample=appearances.filter(a=>a.goals!==null).slice(0,20);
   result={checked:Date.now(),appearances:appearances.slice(0,20),games:sample.length,goals:sample.reduce((sum,a)=>sum+a.goals,0)};
  }catch{result.failed=true;}
  histories.set(key,result);
  return result;
 })();
 historyRequests.set(key,request);
 try{return await request;}finally{historyRequests.delete(key);}
}
function formSample(appearances,stat,limit){
 const games=appearances.slice(0,10),known=games.filter(g=>g[stat]!=null);
 return {games,observed:known.length,hits:known.filter(g=>g[stat]>=limit).length};
}
