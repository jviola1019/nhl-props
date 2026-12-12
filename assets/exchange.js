'use strict';
const gateway='https://gateway.polymarket.us/v1';
const exchanges=new Map(), histories=new Map();
const marketTypes={hockey_player_goals:'Goals',hockey_player_points:'Points',hockey_player_assists:'Assists'};
function fresh(stamp,now=Date.now()){
 return Number.isFinite(stamp)&&now>=stamp&&now-stamp<60000;
}
function eventSlug(game){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(game.start);
 const day=['year','month','day'].map(k=>parts.find(i=>i.type===k).value).join('-');
 return ['nhl',game.away.abbr,game.home.abbr,day].join('-').toLowerCase();
}
function catalog(event,game,slug){
 if(event?.slug!==slug||!event.active||event.ended||event.closed||event.archived||
   !(Math.abs(Date.parse(event.startTime)-game.start)<10800000))return [];
 const teams=new Map((event.teams||[]).map(t=>[t.id,[game.away,game.home].find(s=>cleanName(s.name)===cleanName(t.safeName)||cleanName(s.abbr)===cleanName(t.abbreviation))?.abbr]));
 if(![game.away,game.home].every(s=>[...teams.values()].includes(s.abbr)))return [];
 const groups={Goals:[],Points:[],Assists:[]};
 for(const m of event.markets||[]){
  const market=marketTypes[m.sportsMarketType],limit=Number(m.line),team=teams.get(m.metadata?.teamId);
  if(!market||!team||!m.active||m.closed||m.hidden||m.archived||m.status!=='MARKET_STATUS_OPEN'||
    !Number.isSafeInteger(limit)||limit<1||limit>10||!m.metadata.playerName||!/^[a-z0-9-]+$/.test(m.slug))continue;
  if(![true,false].every(long=>m.marketSides?.some(s=>s.long===long&&s.tradable&&s.description===(long?'Yes':'No'))))continue;
  const spread=Number(m.bestAskQuote?.value)-Number(m.bestBidQuote?.value);
  groups[market].push({slug:m.slug,limit,team,player:m.metadata.playerName,market,spread:spread>=0?spread:1});
 }
 const chosen=[];
 for(const [name,group] of Object.entries(groups)){
  group.sort((a,b)=>a.limit-b.limit||a.spread-b.spread);
  chosen.push(...group.slice(0,name==='Goals'?6:3));
 }
 return chosen;
}
function parseDepth(payload,contract){
 const book=payload?.marketData,stamp=Date.parse(book?.transactTime);
 if(book?.marketSlug!==contract.slug||book.state!=='MARKET_STATE_OPEN'||!fresh(stamp))return [];
 function levels(list){return (list||[]).filter(l=>l.px?.currency==='USD'&&Number(l.qty)>=1).map(l=>Number(l.px.value)).filter(p=>p>0&&p<1);}
 const bid=Math.max(...levels(book.bids)),offer=Math.min(...levels(book.offers));
 if(bid>=offer)return [];
 return [['Yes',offer],['No',1-bid]].filter(([,p])=>p>0&&p<1).map(([side,p])=>({
  ...contract,id:contract.slug+'-'+side,side,line:contract.limit+'+ · '+side,p,stamp,
  decimal:1/p,american:p>.5?-Math.round(100*p/(1-p)):Math.round(100*(1-p)/p)
 }));
}
function quotes(game){
 if(!game||state(best(game))==='post')return [];
 const players=statsCache.get(game.espn)?.players||[];
 return (exchanges.get(game.id)?.rows||[]).filter(r=>{
  if(!fresh(r.stamp))return false;
  const p=players.find(p=>p.team===r.team&&cleanName(p.name)===cleanName(r.player));
  return p?.[r.market.toLowerCase()]==null||p[r.market.toLowerCase()]<r.limit;
 });
}
async function getHistory(player,game){
 const key=player.id+'-'+game.espn,old=histories.get(key);
 if(old&&Date.now()-old.checked<(old.games?21600000:120000))return;
 histories.set(key,{checked:Date.now()});
 try{
  const j=await fetchJSON('https://site.web.api.espn.com/apis/common/v3/sports/hockey/nhl/athletes/'+encodeURIComponent(player.id)+'/gamelog');
  const goal=j.names.indexOf('goals'),toi=j.names.indexOf('timeOnIcePerGame'),records=new Map();
  for(const season of j.seasonTypes||[])if(/Regular Season/i.test(season.displayName))for(const cat of season.categories||[])for(const r of cat.events||[]){
   const e=j.events?.[r.eventId],day=Date.parse(e?.gameDate),n=Number(r.stats?.[goal]);
   if(e?.leagueAbbreviation==='NHL'&&/^(W|L|OTL|SOL|OTW|SOW)$/.test(e.gameResult)&&day<game.start&&String(r.eventId)!==game.espn&&seconds(r.stats[toi])>0&&r.stats[goal]!==''&&r.stats[goal]!=null&&Number.isInteger(n)&&n>=0)records.set(r.eventId,{day,n});
  }
  const last=[...records.values()].sort((a,b)=>b.day-a.day).slice(0,20);
  histories.set(key,{checked:Date.now(),games:last.length,goals:last.reduce((sum,r)=>sum+r.n,0)});
 }catch{/* An absent baseline cannot qualify a pick. */}
}
async function loadExchange(game,force=false){
 if(!game?.espn||!game.away.abbr||!game.home.abbr||!Number.isFinite(game.start)||state(best(game))==='post')return;
 let entry=exchanges.get(game.id);
 if(!entry){entry={rows:[],contracts:[],checked:0,catalogAt:0};exchanges.set(game.id,entry);}
 if(entry.pending||(!force&&Date.now()-entry.checked<9500))return;
 entry.pending=true;
 try{
  if(Date.now()-entry.catalogAt>120000){
   const slug=eventSlug(game);
   const data=await fetchJSON(gateway+'/events/slug/'+encodeURIComponent(slug));
   entry.contracts=catalog(data.event,game,slug);entry.catalogAt=Date.now();
  }
  const next=[],queue=[...entry.contracts];
  async function worker(){
   while(queue.length){
    const c=queue.shift();
    try{const data=await fetchJSON(gateway+'/markets/'+encodeURIComponent(c.slug)+'/book');next.push(...parseDepth(data,c));}catch{}
   }
  }
  await Promise.all([worker(),worker(),worker()]);
  entry.rows=next.sort((a,b)=>a.market.localeCompare(b.market)||a.player.localeCompare(b.player)||b.side.localeCompare(a.side));
  entry.error=false;
 }catch{entry.rows=[];entry.error=true;}
 finally{entry.checked=Date.now();entry.pending=false;}
 if(active()?.id!==game.id)return;
 renderTable();renderPick();armExpiry();
 const d=statsCache.get(game.espn);
 if(state(best(game))==='in'&&d){
  const candidates=d.players.filter(p=>!p.goalie&&entry.rows.some(r=>r.market==='Goals'&&r.side==='Yes'&&r.team===p.team&&cleanName(r.player)===cleanName(p.name)));
  await Promise.all(candidates.map(p=>getHistory(p,game)));
  if(active()?.id===game.id){renderPick();armExpiry();}
 }
}
function poissonTail(rate,need){
 let term=Math.exp(-rate),below=term;
 for(let k=1;k<need;k++){term*=rate/k;below+=term;}
 return Math.max(0,1-below);
}
function candidate(game){
 const d=statsCache.get(game?.espn),s=d?.game.status,clock=seconds(s?.displayClock);
 if(!d||state(best(game))!=='in'||!fresh(d.latest)||statsFailed.has(game.espn)||![1,2,3].includes(s.period)||clock===null||clock>1200||/intermission|end of/i.test(s.type.detail||s.type.shortDetail||''))return;
 const remaining=(3-s.period)*20+clock/60;
 let top;
 for(const r of quotes(game)){
  if(r.market!=='Goals'||r.side!=='Yes')continue;
  const ps=d.players.filter(p=>p.team===r.team&&cleanName(p.name)===cleanName(r.player));
  const p=ps[0],h=histories.get(p?.id+'-'+game.espn);
  if(ps.length!==1||!h||!(h.games>=15)||p.goals==null||!(seconds(p.toi)>0)||r.limit<=p.goals)continue;
  const rate=h.goals/h.games*remaining/60,prob=poissonTail(rate,r.limit-p.goals);
  const fee=Math.ceil(100*.11*r.p*(1-r.p))/100,cost=r.p+fee,edge=poissonTail(rate*.8,r.limit-p.goals)-cost;
  if(edge>=.05&&(!top||edge>top.edge))top={r,h,prob,edge,fee,remaining};
 }
 return top;
}
