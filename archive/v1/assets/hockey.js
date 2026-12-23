'use strict';
const FEEDS={
 scoreboard:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard',
 summary:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=',
 odds:'https://www.bovada.lv/services/sports/event/v2/events/A/description/hockey/nhl?preMatchOnly=false'
};
function cleanName(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function espnImage(value){
 try{const u=new URL(value);return u.origin==='https://a.espncdn.com'&&u.pathname.startsWith('/i/')?u.href:'';}catch{return '';}
}
function seconds(value){const m=/^(\d+):([0-5]\d)$/.exec(String(value));return m?Number(m[1])*60+Number(m[2]):null;}
function readSide(c){
 const t=c.team||{};
 return {id:String(t.id||c.id),name:t.displayName,short:t.name||t.shortDisplayName||t.displayName,city:t.location||'',abbr:t.abbreviation||'',logo:espnImage(t.logo||t.logos?.[0]?.href),score:c.score,
 record:(c.records||c.record||[]).find(r=>r.type==='total')?.summary||''};
}
function competition(c,status,id){
 const away=c?.competitors?.find(t=>t.homeAway==='away'),home=c?.competitors?.find(t=>t.homeAway==='home');
 if(!away||!home)return null;
 return {id:String(id),espn:String(id),away:readSide(away),home:readSide(home),start:Date.parse(c.date),venue:c.venue?.fullName||'',status:status||c.status||{},odds:null};
}
function parseSlate(data){
 if(!Array.isArray(data.events))throw Error('Invalid scoreboard');
 return data.events.map(e=>competition(e.competitions?.[0],e.status,e.id)).filter(Boolean);
}
function mergeSlate(slate,books){
 const result=slate.map(g=>({...g,odds:null}));
 for(const b of books){
  const found=result.find(g=>cleanName(g.away.name)===cleanName(b.away)&&cleanName(g.home.name)===cleanName(b.home)&&Math.abs(g.start-b.start)<4*3600000);
  if(found){found.odds=b;continue;}
  const side=(name,short)=>({id:'',name,short,abbr:'',city:'',logo:'',record:''});
  result.push({id:'book-'+b.id,espn:'',odds:b,away:side(b.away,b.awayShort),home:side(b.home,b.homeShort),start:b.start,venue:'',status:{type:{state:b.live?'in':'pre'}}});
 }
 const rank={in:0,post:1,pre:2};
 return result.sort((a,b)=>(rank[a.status.type?.state]??3)-(rank[b.status.type?.state]??3)||a.start-b.start);
}
function parseGame(data,id){
 if(String(data.header?.id)!==id)throw Error('Wrong summary');
 const c=data.header.competitions?.[0],game=competition(c,c?.status,id);
 if(!game)throw Error('No competition');
 const venue=data.gameInfo?.venue||{},teams=new Map(),players=[],events=[],scoring=[];
 for(const t of data.boxscore?.teams||[]){
  teams.set(String(t.team.id),Object.fromEntries((t.statistics||[]).map(s=>[s.name,s.displayValue])));
 }
 const seenPlayers=new Set();
 for(const t of data.boxscore?.players||[])for(const group of t.statistics||[]){
  if(!['forwards','defenses','defensemen','defencemen','defenders','defense','skaters','goalies'].includes(group.name))continue;
  for(const r of group.athletes||[]){
   if(r.athlete?.scratched||!r.stats?.length||seenPlayers.has(r.athlete.id))continue;
   seenPlayers.add(r.athlete.id);
   const values=Object.fromEntries(group.keys.map((k,i)=>[k,r.stats[i]]));
   const num=k=>values[k]!==''&&values[k]!=null&&Number.isFinite(Number(values[k]))?Number(values[k]):null;
   const goals=num('goals'),assists=num('assists');
   players.push({id:String(r.athlete.id),name:r.athlete.displayName,team:t.team.abbreviation,goalie:group.name==='goalies',saves:num('saves'),against:num('goalsAgainst'),faced:num('shotsAgainst'),savePct:values.savePct,position:r.athlete.position?.abbreviation||'',head:espnImage(r.athlete.headshot?.href),goals,assists,points:goals===null||assists===null?null:goals+assists,shots:num('shotsTotal'),toi:values.timeOnIce||'—'});
  }
 }
 const used=new Set(),postseason=Number(data.header.season?.type)===3;
 let latest=0,elapsed=0;
 for(const p of data.plays||[]){
  if(used.has(p.id))continue;used.add(p.id);
  const period=Number(p.period?.number),within=seconds(p.clock?.displayValue);
  const stamp=Date.parse(p.wallclock||p.modified);if(Number.isFinite(stamp))latest=Math.max(stamp,latest);
  if(!period||within===null||/shootout/i.test(p.period?.displayValue||'')||(!postseason&&period>4))continue;
  const time=(period-1)*20+within/60;elapsed=Math.max(elapsed,time);
  const kind=p.type?.text,team=String(p.team?.id);
  if(!['Shot','Goal'].includes(kind)||![game.away.id,game.home.id].includes(team))continue;
  events.push({time,team,goal:kind==='Goal'});
  if(kind==='Goal')scoring.push({time,team,period,clock:p.clock.displayValue,text:p.text,score:p.awayScore+'–'+p.homeScore});
 }
 events.sort((a,b)=>a.time-b.time);scoring.sort((a,b)=>b.time-a.time);
 return {game,venue:venue.fullName||'',image:espnImage(venue.images?.[0]?.href),teams,players,events,scoring,hasPlays:Array.isArray(data.plays)&&data.plays.length>0,elapsed,latest,checked:Date.now()};
}
function gameProgress(g){
 const state=g?.status?.type?.state;
 if(state==='post')return Infinity;
 if(state!=='in')return -1;
 return (g.status.period||0)*100000-(seconds(g.status.displayClock)??1200);
}
function metricForProp(row,player){
 if(!player)return '—';
 if(/save/i.test(row.market)&&player.saves!=null)return player.saves+' SV';
 if(/shots on goal/i.test(row.market)&&player.shots!==null)return player.shots+' SOG';
 if(/assists/i.test(row.market)&&player.assists!==null)return player.assists+' A';
 if(/points/i.test(row.market)&&player.points!==null)return player.points+' PTS';
 if(/goal/i.test(row.market)&&player.goals!==null)return player.goals+' G';
 return '—';
}
