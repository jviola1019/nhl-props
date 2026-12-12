'use strict';
const central='America/Chicago';
function dateKey(stamp,zone=central){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(stamp);
 return ['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-');
}
function addDay(key,n){
 const noon=Date.parse(key+'T12:00:00Z');
 return new Date(noon+n*86400000).toISOString().slice(0,10);
}
function listGames(payload,day){
 return (payload.events||[]).flatMap(e=>{
  const c=e.competitions?.[0],start=Date.parse(c?.date);
  if(!Number.isFinite(start)||dateKey(start)!==day)return [];
  const teams={},players=[];
  for(const entry of c.competitors||[]){
   const t=entry.team,team={id:String(t.id),name:t.displayName,abbr:t.abbreviation};
   teams[entry.homeAway]=team;
   for(const l of entry.leaders||[]){
    if(!['points','goals','assists'].includes(l.name))continue;
    const a=l.leaders?.[0]?.athlete;
    if(!a?.id||a.active===false||(a.team?.id&&String(a.team.id)!==team.id))continue;
    players.push({id:String(a.id),name:a.displayName,head:espnImage(a.headshot),team:team.abbr,stat:l.name});
   }
  }
  if(!teams.away||!teams.home)return [];
  return [{id:String(e.id),start,...teams,players,status:e.status?.type?.name||'',state:e.status?.type?.state||'',venue:c.venue?.fullName||''}];
 }).sort((a,b)=>a.start-b.start);
}
function scheduled(g,now=Date.now()){
 return g?.state==='pre'&&g.start>now&&!/POSTPON|CANCEL|SUSPEND|DELAY/i.test(g.status);
}
function slugsFor(g){
 const alias={MTL:'MON',WSH:'WAS',NSH:'NAS',VGK:'VEG',CBJ:'CLS'};
 const variants=t=>[...new Set([t.abbr,alias[t.abbr]].filter(Boolean))];
 const day=dateKey(g.start,'America/New_York');
 return variants(g.away).flatMap(a=>variants(g.home).map(h=>['nhl',a,h,day].join('-').toLowerCase()));
}
function marketIds(event,g){
 const refs={};
 if(!event?.active||event.ended||event.live||event.closed||event.archived||
    !slugsFor(g).includes(event.slug)||!(Math.abs(Date.parse(event.startTime)-g.start)<10800000))return refs;
 const teamMap=new Map();
 for(const team of event.teams||[]){
  const matched=[g.away,g.home].find(s=>cleanName(s.name)===cleanName(team.safeName)||cleanName(s.abbr)===cleanName(team.abbreviation));
  if(matched)teamMap.set(team.id,matched.abbr);
 }
 if(new Set(teamMap.values()).size!==2)return refs;
 for(const m of event.markets||[]){
  if(!m.active||m.closed||m.archived||m.hidden||m.status!=='MARKET_STATUS_OPEN'||Number(m.line)!==1||!/^[a-z0-9-]+$/.test(m.slug))continue;
  const stat=({hockey_player_points:'points',hockey_player_goals:'goals',hockey_player_assists:'assists'})[m.sportsMarketType];
  if(!stat||![true,false].every(long=>m.marketSides?.some(s=>s.long===long&&s.tradable&&s.description===(long?'Yes':'No'))))continue;
  const key=[teamMap.get(m.metadata?.teamId),cleanName(m.metadata?.playerName),stat].join('/');
  refs[key]=m.slug;
 }
 return refs;
}
function research(g,p,log,refs={}){
 const raw=priorAppearances(log,{espn:g.id,start:g.start}).slice(0,20);
 const sample=raw.map(r=>r[p.stat]).filter(v=>v!==null);
 if(sample.length<15)return null;
 const hits=sample.filter(v=>v>=1).length;
 const key=[p.team,cleanName(p.name),p.stat].join('/');
 return {...p,game:g.id,n:sample.length,hits,last:raw.slice(0,10).map(r=>r[p.stat]),slug:refs[key]||''};
}
function fee(p){return Math.ceil(100*.11*p*(1-p))/100;}
function estimate(r,side){return ((side==='Yes'?r.hits:r.n-r.hits)+2)/(r.n+4);}
function ceiling(r,side){
 const estimateP=estimate(r,side);
 for(let cents=99;cents>=1;cents--){const price=cents/100;if(estimateP-price-fee(price)>=.05-1e-9)return price;}
 return 0;
}
function american(p){
 if(!(p>0&&p<1))return '—';
 const a=p>.5?-Math.round(100*p/(1-p)):Math.round(100*(1-p)/p);
 return '('+(a>0?'+':'')+a+')';
}
function bestSide(r,quotes=[],now=Date.now()){
 const sides=['Yes','No'].map(side=>{
  const p=estimate(r,side),limit=ceiling(r,side);
  const q=quotes.find(q=>q.side===side&&fresh(q.stamp,now));
  const gap=q?p-q.p-fee(q.p):null;
  return {r,side,p,limit,q,gap,qualified:!!q&&q.p<=limit+1e-9};
 });
 return sides.sort((a,b)=>Number(b.qualified)-Number(a.qualified)||(a.qualified?b.gap-a.gap:b.p-a.p))[0];
}
function flaggedPlayers(report){
 if(!Array.isArray(report.injuries))throw Error('Missing injury report');
 const flags=new Set();
 for(const team of report.injuries)for(const i of team.injuries||[]){
  if(/out|injured reserve|day.to.day|questionable|doubtful|suspend/i.test(i.status||'')&&i.athlete?.displayName)flags.add(String(team.id)+'/'+cleanName(i.athlete.displayName));
 }
 return flags;
}
function injuryKey(g,r){return (g.away.abbr===r.team?g.away.id:g.home.id)+'/'+cleanName(r.name);}
