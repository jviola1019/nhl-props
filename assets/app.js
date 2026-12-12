'use strict';
const $=id=>document.getElementById(id);
const time=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'});
const date=t=>Number.isFinite(t)?new Date(t).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'Scheduled';
const clockLabel=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const storeKey='icewire-watch-v1', statsCache=new Map(), requests=new Map();
let watched=new Set();
try{const a=JSON.parse(localStorage.getItem(storeKey)||'[]');if(Array.isArray(a))watched=new Set(a.filter(x=>typeof x==='string').slice(-250));}catch{}
const extraDates=new Map();
let schedule=[],books=[],games=[],selected='',view='props',chartMetric='shots',visible=35;
let chosenGame=false,chosenView=false,bookChecked=false;
let auto=true,oddsOK=false,slateOK=false,oddsAt=0,slateAt=0,bookPoll=0,statsFailed=new Set(),pointerAction=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)'), animations=new Map();
function animate(node,frames,duration){
 if(!node||!pointerAction||reduced.matches||!window.IceVisuals)return;
 animations.get(node)?.stop();
 const a=IceVisuals.transition(node,frames,duration);animations.set(node,a);
 a.then(()=>{if(animations.get(node)===a)animations.delete(node);});
}
document.addEventListener('pointerdown',()=>{pointerAction=true;},true);
document.addEventListener('keydown',()=>{pointerAction=false;},true);
reduced.addEventListener('change',()=>{for(const a of animations.values())a.stop();animations.clear();});
function el(tag,cls='',txt=''){
 const node=document.createElement(tag);if(cls)node.className=cls;node.textContent=txt;return node;
}
function put(parent,tag,cls,txt){const node=el(tag,cls,txt);parent.append(node);return node;}
function svg(tag,attrs={},txt=''){
 const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
 n.textContent=txt;return n;
}
function opts(node,list,preferred){
 const sig=JSON.stringify(list);if(node.dataset.list!==sig){node.replaceChildren(...list.map(([id,n])=>new Option(n,id)));node.dataset.list=sig;}
 node.value=list.some(([id])=>id===preferred)?preferred:(list[0]?.[0]||'');
}
const active=()=>games.find(g=>g.id===selected);
const detail=()=>statsCache.get(active()?.espn);
function best(g){
 const d=statsCache.get(g?.espn);
 if(!g||!d)return g;
 return gameProgress(d.game)>=gameProgress(g)?{...g,away:d.game.away,home:d.game.home,status:d.game.status}:g;
}
function state(g){return g?.status?.type?.state||'pre';}
function phase(g){
 if(!g)return 'Awaiting schedule';
 if(state(g)==='post')return g.status.type.shortDetail||'Final';
 if(state(g)==='in')return 'Live';
 return date(g.start);
}
function gameName(g){return g.away.short+' @ '+g.home.short;}
function renderSchedule(){
 const g=active();opts($('games'),games.length?games.map(x=>[x.id,gameName(x)]):[['','No games available']],selected);
 const rail=$('slate'),snap=JSON.stringify(games.map(x=>[x.id,phase(best(x)),best(x).away.score,best(x).home.score,selected===x.id]));
 if(rail.dataset.snap===snap)return;rail.dataset.snap=snap;
 const focused=document.activeElement?.dataset.ticket,scroll=rail.scrollLeft;
 const frag=document.createDocumentFragment();for(const item of games){
  const v=best(item),b=el('button','ticket'+(state(v)==='in'?' live':''));b.type='button';b.dataset.ticket=item.id;
  b.setAttribute('aria-label',gameName(v)+' · '+phase(v));b.setAttribute('aria-pressed',String(item.id===selected));
  put(b,'span','ticketPhase',phase(v));
  for(const side of [v.away,v.home]){put(b,'span','club',side.abbr||side.short);put(b,'span','smallScore',state(v)==='pre'?'—':side.score??'—');}
  frag.append(b);
 }
 rail.replaceChildren(frag);rail.scrollLeft=scroll;if(focused)Array.from(rail.children).find(b=>b.dataset.ticket===focused)?.focus({preventScroll:true});
}
function showImage(node,href){
 if(node.dataset.href===href)return;
 node.dataset.href=href;node.hidden=!href;
 node.onerror=()=>{node.hidden=true;};if(href)node.src=href;else node.removeAttribute('src');
}
function hero(){
 const g=best(active()),d=detail();
 for(const side of ['away','home']){
  const t=g?.[side],node=$(side),sig=JSON.stringify([t,state(g)]);
  if(node.dataset.snap===sig)continue;node.dataset.snap=sig;node.replaceChildren();
  const fallback=el('span','crest fallback',t?.abbr||'—');
  if(t?.logo){const img=el('img','crest');img.alt='';img.src=t.logo;img.onerror=()=>img.replaceWith(fallback);node.append(img);}else node.append(fallback);
  const text=put(node,'div','teamText','');put(text,'small','',[t?.city,side==='away'?'Away':'Home',t?.record].filter(Boolean).join(' · '));put(text,'strong','',t?.short||'—');
  put(node,'span','bigScore',state(g)==='pre'?'—':t?.score??'—');
 }
 $('phase').classList.toggle('live',state(g)==='in');$('phase').textContent=phase(g);
 $('periodclock').textContent=state(g)==='in'?g.status.type?.shortDetail||'In play':'';
 $('venue').textContent=d?.venue||g?.venue||'Venue unavailable';
 const received=g?.espn?Math.max(slateAt,d?.checked||0):0;
 $('scoretime').textContent=(!slateOK&&statsFailed.has(g?.espn)?'Last score check ':'Score checked ')+(received?clockLabel(received):'—');
 showImage($('arena'),d?.image||'');
}
function paintBars(){
 const d=detail(),g=best(active()),node=$('bars');node.replaceChildren();
 const away=d?.teams.get(g?.away.id),home=d?.teams.get(g?.home.id);
 if(!away||!home){put(node,'p','unavailable',state(g)==='pre'?'Team totals appear after puck drop.':'Team totals unavailable.');return;}
 const legend=put(node,'div','compareHead','');
 for(const [k,t] of [['away',g.away],['home',g.home]]){const name=put(legend,'span','','');name.append(el('i','swatch '+k),document.createTextNode(t.abbr));}
 for(const [key,label] of [['shotsTotal','Shots on goal'],['hits','Hits'],['blockedShots','Blocked shots'],['faceoffsWon','Faceoffs won'],['penaltyMinutes','Penalty minutes']]){
  const a=away[key],h=home[key];if(a==null||h==null)continue;
  const aa=Number(a),hh=Number(h);if(!Number.isFinite(aa+hh))continue;
  const row=put(node,'div','metric',''),labels=put(row,'div','barlabels','');
  put(labels,'strong','',a);put(labels,'span','',label);put(labels,'strong','',h);
  const bar=svg('svg',{class:'splitbar',viewBox:'0 0 100 5',preserveAspectRatio:'none','aria-hidden':'true'});
  if(aa+hh>0){const pct=100*aa/(aa+hh);bar.append(svg('rect',{class:'compAway',width:pct,height:5}),svg('rect',{class:'compHome',x:pct,width:100-pct,height:5}));}
  row.append(bar);
 }
}
function paintScoring(){
 const node=$('log'),d=detail();node.replaceChildren();
 if(!d?.scoring.length){put(node,'p','unavailable',d?.hasPlays?'No goals recorded.':state(active())==='pre'?'Scoring plays appear after puck drop.':'Scoring plays unavailable.');return;}
 for(const p of d.scoring.slice(0,5)){
  const row=put(node,'div','logItem','');put(row,'span','logTime','P'+p.period+' · '+p.clock);
  const description=put(row,'div','','');put(description,'p','',p.text);put(description,'span','sub',(p.team===d.game.away.id?d.game.away.abbr:d.game.home.abbr)+' · '+p.score);
 }
}
let inspect=null;
function drawChart(){
 const d=detail(),g=best(active()),plot=$('chart');plot.replaceChildren();$('legend').replaceChildren();
 $('shots').setAttribute('aria-pressed',String(chartMetric==='shots'));$('goals').setAttribute('aria-pressed',String(chartMetric==='goals'));
 $('lastPlay').textContent=d?.latest?'Last play '+clockLabel(d.latest):'';
 const none=!d?.hasPlays;$('chartEmpty').hidden=!none;plot.hidden=none;
 if(none){$('chartEmpty').textContent=state(g)==='pre'?'The chart opens at puck drop.':'Play-by-play unavailable.';$('readout').textContent='Game minutes elapsed';inspect=null;return;}
 const data=d.events.filter(e=>chartMetric==='shots'||e.goal),elapsed=Math.max(.1,d.elapsed);
 const boundary=Math.max(20,Math.ceil(elapsed/20)*20);
 const teams=[d.game.away,d.game.home];
 const points=teams.map(t=>{let count=0;return [[0,0],...data.filter(e=>e.team===t.id).map(e=>[e.time,++count]),[elapsed,count]];});
 const maximum=Math.max(2,...points.map(p=>p[p.length-1][1])),step=maximum<=4?1:maximum<=12?3:maximum<=30?5:10,yMax=Math.ceil(maximum/step)*step;
 const x=t=>28+422*t/boundary,y=v=>114-100*v/yMax;
 const title=chartMetric==='shots'?'Cumulative shots on goal':'Cumulative goals';plot.setAttribute('aria-label',title+'. Use left and right arrows to inspect elapsed minutes.');
 plot.append(svg('title',{},title),svg('desc',{},'Step lines show regulation and overtime plays by elapsed minute. Shootouts are excluded.'));
 for(let v=0;v<=yMax;v+=step){plot.append(svg('line',{x1:28,x2:450,y1:y(v),y2:y(v),class:'gridline'}),svg('text',{x:21,y:y(v)+4,'text-anchor':'end',class:'axis'},v));}
 const tick=boundary>60?20:10;for(let v=0;v<=boundary;v+=tick)plot.append(svg('text',{x:x(v),y:134,'text-anchor':v===boundary?'end':v===0?'start':'middle',class:'axis'},v+'′'));
 for(const [i,p] of points.entries()){
  const side=i?'home':'away',num=p[p.length-1][1],entry=put($('legend'),'span','','');
  entry.append(el('i','swatch '+side),document.createTextNode(teams[i].abbr+' '),el('b','',String(num)));
  plot.append(svg('path',{class:'trace '+side,d:IceVisuals.stepPath(p.map(([t,v])=>[x(t),y(v)]))}),svg('circle',{cx:x(elapsed),cy:y(num),r:3.2,class:i?'compHome':'compAway'}));
 }
 const marker=svg('line',{y1:13,y2:114,class:'marker',visibility:'hidden'});plot.append(marker);
 inspect={boundary,elapsed,points,teams,x,marker,minute:null};
 $('readout').textContent='Game minutes elapsed';
}
function inspectMinute(t){
 if(!inspect)return;const i=inspect;
 i.minute=Math.max(0,Math.min(t,i.elapsed));const counts=i.points.map(p=>p.filter(([x])=>x<=i.minute).at(-1)?.[1]??0);
 i.marker.setAttribute('visibility','visible');i.marker.setAttribute('x1',i.x(i.minute));i.marker.setAttribute('x2',i.x(i.minute));
 const sec=Math.round(i.minute*60);$('readout').textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+' elapsed · '+i.teams.map((t,n)=>t.abbr+' '+counts[n]).join(' / ');
}
$('chart').onpointermove=e=>{if(!inspect)return;const matrix=$('chart').getScreenCTM();if(!matrix)return;const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());inspectMinute((pt.x-28)*inspect.boundary/422);};
function clearInspector(){if(inspect){inspect.marker.setAttribute('visibility','hidden');inspect.minute=null;}$('readout').textContent='Game minutes elapsed';}
$('chart').onpointerleave=clearInspector;$('chart').onblur=clearInspector;
$('chart').onkeydown=e=>{if(!inspect||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const t=inspect.minute??0;inspectMinute(e.key==='Home'?0:e.key==='End'?inspect.elapsed:t+(e.key==='ArrowRight'?1:-1));};
function titleRow(labels){
 const tr=el('tr');for(const [name,cls] of labels){const th=put(tr,'th',cls||'',name);th.scope='col';if(!name)th.setAttribute('aria-label','Watch');}
 $('columns').replaceChildren(tr);
}
function price(row){
 const format=$('format').value;
 if(format==='Decimal')return row.decimal.toFixed(2);
 if(format==='Contract ¢')return fmtCents(row.p);
 return '('+(row.american>0?'+':'')+row.american+')';
}
function propRow(r,g,people){
 const tr=el('tr'),pin=put(tr,'td','starcell',''),saved=watched.has(r.id);
 const star=put(pin,'button','star',saved?'★':'☆');star.dataset.id=r.id;star.setAttribute('aria-pressed',String(saved));star.setAttribute('aria-label',(saved?'Unwatch ':'Watch ')+r.player+', '+r.market+', '+r.line);
 const player=put(tr,'td','person',r.player);put(player,'span','sub',view==='watch'?gameName(g):r.team);put(player,'span','sub mOnly',r.market);
 put(tr,'td','dOnly',r.market);put(tr,'td','',r.line);
 const val=metricForProp(r,people.get(cleanName(r.player)));put(tr,'td','number dOnly',val);
 const odds=put(tr,'td','number odds','');put(odds,'span','priceTile',price(r));const stamp=put(odds,'small','stamp','');stamp.dataset.quoteTime=r.stamp;stamp.textContent=quoteAge(r.stamp);
 return tr;
}
function boxRow(row,goalie){
 const tr=el('tr'),td=put(tr,'td','',''),athlete=put(td,'div','athlete','');
 if(row.head){const img=el('img','headshot');img.alt='';img.loading='lazy';img.src=row.head;img.onerror=()=>{img.hidden=true;};athlete.append(img);}
 const player=put(athlete,'span','person',row.name);put(player,'span','sub',row.team+' · '+row.position);
 for(const value of goalie?[row.saves,row.faced,row.against,row.savePct,row.toi]:[row.goals,row.assists,row.points,row.shots,row.toi])put(tr,'td','number',value??'—');
 return tr;
}
function renderTable(){
 const isBox=view==='box',watch=view==='watch',goalie=$('position').value==='Goalies',g=active(),d=detail();
 $('tableTitle').textContent=isBox?'Player box score':watch?'Your watchlist':'Player markets';$('book').textContent=isBox?'ESPN':'Polymarket US';
 for(const [id,key] of [['all','props'],['watch','watch'],['box','box']])$(id).setAttribute('aria-pressed',String(key===view));
 $('watch').textContent='Watchlist'+(watched.size?' ('+watched.size+')':'');
 $('format').hidden=$('market').hidden=isBox;$('position').hidden=!isBox;$('order').hidden=!isBox||goalie;
 const rows=[],term=cleanName($('search').value);let message='',total=0,health='',severity='';
 if(isBox){
  titleRow((goalie?['Goalie','SV','SA','GA','SV%','TOI']:['Skater','G','A','PTS','SOG','TOI']).map((name,i)=>[name,i?'right':'']));
  const sort=$('order').value;
  const val=r=>sort==='toi'?seconds(r.toi)??-1:r[sort]??-1;
  const matches=(d?.players||[]).filter(r=>r.goalie===goalie&&cleanName(r.name+r.team).includes(term)).sort((a,b)=>(goalie?(b.saves??-1)-(a.saves??-1):val(b)-val(a))||a.name.localeCompare(b.name));
  total=matches.length;for(const r of matches.slice(0,visible))rows.push(boxRow(r,goalie));
  health=d?(statsFailed.has(g.espn)?'Update failed · Last box score ':'ESPN · Stats checked ')+time(d.checked):'ESPN · '+(requests.has('detail:'+g?.espn)?'Checking game stats':'No box score available');
  if(statsFailed.has(g?.espn))severity='error';
  message=term?'No players match your search.':state(g)==='pre'?'Player totals appear after puck drop.':'No player totals available for this game.';
 }else{
  titleRow([['','starcell'],['Player'],['Market','dOnly'],['Line'],['This game','right dOnly'],['Odds','right']]);
  const available=watch?games:g?[g]:[];
  const base=available.flatMap(game=>quotes(game).filter(r=>!watch||watched.has(r.id)).map(row=>({row,game})));
  opts($('market'),[['','All markets'],...[...new Set(base.map(({row})=>row.market))].sort().map(x=>[x,x])],$('market').value);
  const market=$('market').value;
  const matches=base.filter(({row:r})=>(!market||r.market===market)&&cleanName(r.player+r.team).includes(term));total=matches.length;
  const rosters=new Map();
  for(const {row,game} of matches.slice(0,visible)){
   if(!rosters.has(game.id)){
    const map=new Map();for(const p of statsCache.get(game.espn)?.players||[]){const name=cleanName(p.name);map.set(name,map.has(name)?null:p);}rosters.set(game.id,map);
   }
   rows.push(propRow(row,game,rosters.get(game.id)));
  }
  const feed=exchanges.get(g?.id);
  health=!g&&!slateOK&&!requests.has('slate')?'Game schedule unavailable':watch?'Watched contracts · Under 60s':feed?.error?'Exchange unavailable':feed?.checked?'Order books checked '+time(feed.checked):'Checking exchange coverage…';
  if(feed?.error)severity='error';
  message=watch?'No watched contracts have a fresh price.':term||market?'No contracts match these filters.':state(best(g))==='post'?'Final score. Player markets have closed.':feed?.error?'Exchange feed unavailable. Prices will return after a fresh update.':feed?.checked?'No open player quotes under 60 seconds for this matchup.':'Waiting for timestamped order books…';

 }
 $('health').textContent=health+(auto?'':' · Paused');$('health').dataset.state=severity;$('count').textContent=total+' '+(isBox?(total===1?'player':'players'):(total===1?'line':'lines'));
 const focused=document.activeElement?.dataset.id;$('rows').replaceChildren(...rows);
 if(focused){const next=Array.from($('rows').querySelectorAll('button')).find(b=>b.dataset.id===focused);(next||$('watch')).focus({preventScroll:true});}
 $('empty').hidden=total>0;$('empty').textContent=message;
 if(!isBox&&!total&&d?.players.length){const b=put($('empty'),'button','','View player box score');b.onclick=()=>setView('box');}
 $('more').hidden=total<=visible;
}
function render(){
 renderSchedule();hero();drawChart();paintBars();paintScoring();renderTable();renderPick();armExpiry();}
const fmtCents=p=>Number((p*100).toFixed(2))+'¢';
const quoteAge=t=>Math.max(0,Math.floor((Date.now()-Number(t))/1000))+'s old';
function renderPick(){
 const g=active(),node=$('pickBody'),top=g&&candidate(g),d=detail(),feed=exchanges.get(g?.id);
 const why=!g?'Waiting for the game board.':state(best(g))!=='in'?'The model opens during live regulation play.':!quotes(g).length?'Waiting for a fresh, open player market.':!fresh(d?.latest)?'Waiting for a game update under 60 seconds.':'No monitored goal price clears the model threshold.';
 const key=top?JSON.stringify([top.r.id,top.r.stamp,price(top.r),top.prob,top.remaining]):why;
 if(node.dataset.key===key)return;node.dataset.key=key;node.replaceChildren();
 put(node,'span','slipState',top?'Qualifying price':'No qualifying pick');
 put(node,'h3','',top?top.r.player:'No bet');
 if(!top){put(node,'p','slipDesc',why);return;}
 put(node,'p','slipDesc',top.r.limit+'+ goals · Yes · '+top.r.team);
 const stats=put(node,'dl','slipData','');
 for(const [label,value] of [['Exchange odds',price(top.r)],['Model probability',(100*top.prob).toFixed(1)+'%'],['Fee allowance',fmtCents(top.fee)],['Stress-tested margin','+'+(100*top.edge).toFixed(1)+' pp'],['Scoring sample',top.h.goals+' G / '+top.h.games+' GP']]){
  put(stats,'dt','',label);put(stats,'dd','',value);
 }
 const t=put(node,'small','stamp',quoteAge(top.r.stamp));t.dataset.quoteTime=top.r.stamp;
}
let expiryTimer;
function armExpiry(){
 clearTimeout(expiryTimer);const now=Date.now(),times=[];
 for(const v of exchanges.values())for(const r of v.rows)if(fresh(r.stamp,now))times.push(r.stamp+60000);
 const d=detail();if(fresh(d?.latest,now))times.push(d.latest+60000);
 if(times.length)expiryTimer=setTimeout(revalidate,Math.max(0,Math.min(...times)-now));
}
function revalidate(){renderTable();renderPick();armExpiry();}
async function fetchJSON(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),11000);
 try{const r=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('Source unavailable');return await r.json();}finally{clearTimeout(timer);}
}
function once(key,job){
 if(requests.has(key))return requests.get(key);
 const promise=Promise.resolve().then(job).finally(()=>{requests.delete(key);$('refresh').disabled=[...requests.keys()].some(k=>k==='slate'||k==='book'||k==='detail:'+active()?.espn);});
 requests.set(key,promise);$('refresh').disabled=true;return promise;
}
function syncGames(){
 const prior=active(),priorBook=prior?.odds?.id;
 const extra=[];
 for(const snapshot of extraDates.values())for(const item of snapshot.games){
  if(schedule.some(s=>s.id===item.id))continue;
  if(books.some(b=>cleanName(b.away)===cleanName(item.away.name)&&cleanName(b.home)===cleanName(item.home.name)&&Math.abs(b.start-item.start)<4*3600000))extra.push(item);
 }
 games=mergeSlate([...schedule,...extra],books);
 selected=((chosenGame&&games.find(x=>x.id===selected))||(chosenGame&&games.find(x=>priorBook&&x.odds?.id===priorBook))||games.find(x=>state(x)==='in'&&x.espn)||games.find(x=>state(x)==='in')||games.find(x=>state(x)==='pre'&&x.odds?.rows.length)||games[0])?.id||'';
 render();if(auto)loadExchange(active());
 if(active()?.espn&&!statsCache.has(active().espn))updateGame();
}
function updateGame(force=false){
 const id=active()?.espn;if(!id)return;
 const existing=statsCache.get(id);
 if(!force&&existing&&Date.now()-existing.checked<12500)return;
 return once('detail:'+id,async()=>{
  try{
   const summary=parseGame(await fetchJSON(FEEDS.summary+encodeURIComponent(id)),id);statsCache.set(id,summary);statsFailed.delete(id);
   if(statsCache.size>18){for(const key of statsCache.keys())if(key!==id&&key!==active()?.espn){statsCache.delete(key);break;}}
  }catch{statsFailed.add(id);}
  if(active()?.espn===id)render();
 });
}
function refresh(force=false){
 if(document.hidden&&!force)return;
 once('slate',async()=>{
  try{schedule=parseSlate(await fetchJSON(FEEDS.scoreboard));slateAt=Date.now();slateOK=true;}catch{slateOK=false;}
  syncGames();
 });
 if(force||Date.now()-bookPoll>=29500){
  bookPoll=Date.now();once('book',async()=>{
   try{books=parseOdds(await fetchJSON(FEEDS.odds));oddsAt=Date.now();oddsOK=true;}catch{oddsOK=false;}
   bookChecked=true;syncGames();
  });
 }
 loadExchange(active(),force);updateGame(force);if(chosenGame)lookUpScheduledGame(active());
}
function lookUpScheduledGame(g){
 if(!g||g.espn||!Number.isFinite(g.start))return;
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(g.start);
 const day=['year','month','day'].map(key=>parts.find(p=>p.type===key)?.value).join('');
 const snapshot=extraDates.get(day);if(snapshot&&Date.now()-snapshot.checked<300000)return;
 return once('date:'+day,async()=>{
  try{
   const data=parseSlate(await fetchJSON(FEEDS.scoreboard+'?dates='+day));
   extraDates.set(day,{games:data,checked:Date.now()});syncGames();
  }catch{extraDates.set(day,{games:[],checked:Date.now()});}
 });
}
function selectGame(id){
 if(id===selected)return;chosenGame=true;selected=id;visible=35;if(view==='watch')view='props';
 $('market').value='';$('search').value='';
 render();loadExchange(active(),true);updateGame();lookUpScheduledGame(active());
 animate($('pickBody'),{opacity:[0,1],transform:['translateX(10px)','translateX(0px)']},.2);
 animate($('match').querySelector('.hero-content'),{opacity:[.62,1],transform:['translateY(6px)','translateY(0px)']},.22);
 animate($('chart'),{opacity:[.5,1]},.24);
}
function setView(next){
 const previous=view;chosenView=true;view=next;visible=35;$('market').value='';$('search').value='';renderTable();
 if(previous!==next)animate($('table'),{opacity:[.6,1],transform:['translateY(3px)','translateY(0px)']},.16);
}
$('games').onchange=e=>selectGame(e.target.value);
$('slate').onclick=e=>{const b=e.target.closest('button[data-ticket]');if(b)selectGame(b.dataset.ticket);};
for(const [id,tab] of [['all','props'],['watch','watch'],['box','box']])$(id).onclick=()=>setView(tab);
$('navmarkets').onclick=()=>setView('props');$('navbox').onclick=()=>setView('box');$('jumpProps').onclick=()=>setView('props');$('jumpBox').onclick=()=>setView('box');
for(const key of ['shots','goals'])$(key).onclick=()=>{if(chartMetric===key)return;chartMetric=key;drawChart();animate($('chart'),{opacity:[.45,1]},.18);};
for(const id of ['market','order','position','search'])$(id).addEventListener(id==='search'?'input':'change',()=>{chosenView=true;visible=35;renderTable();});
$('format').addEventListener('change',()=>{renderTable();renderPick();});
$('rows').onclick=e=>{
 const b=e.target.closest('button[data-id]');if(!b)return;const id=b.dataset.id,add=!watched.has(id);
 if(add&&!games.some(g=>quotes(g).some(r=>r.id===id))){revalidate();return;}
 if(add&&watched.size>=250){$('health').textContent='Watchlist full. Remove a line before adding another.';return;}
 if(add)watched.add(id);else watched.delete(id);let persisted=true;
 try{localStorage.setItem(storeKey,JSON.stringify([...watched]));}catch{persisted=false;}
 renderTable();if(!persisted)$('health').textContent+=' · Saved for this tab only';
 if(add)animate(Array.from($('rows').querySelectorAll('button')).find(n=>n.dataset.id===id),{transform:['scale(.88)','scale(1.08)','scale(1)']},.2);
};
$('more').onclick=()=>{visible+=50;renderTable();};
$('refresh').onclick=()=>{animate($('refresh').querySelector('svg'),{transform:['rotate(-100deg)','rotate(0deg)']},.3);refresh(true);};
$('auto').onclick=()=>{auto=!auto;$('auto').setAttribute('aria-pressed',String(auto));if(auto)refresh(true);else renderTable();};
function resume(){if(!document.hidden){revalidate();if(auto)refresh(true);}}
window.addEventListener('pageshow',resume);
setInterval(()=>{if(!document.hidden&&auto)loadExchange(active(),true);},10000);
setInterval(()=>{if(document.hidden)return;for(const t of document.querySelectorAll('[data-quote-time]')){if(!fresh(Number(t.dataset.quoteTime))){revalidate();break;}t.textContent=quoteAge(t.dataset.quoteTime);}},1000);
document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);
setInterval(()=>{if(!document.hidden){if(auto)refresh();else renderTable();}},15000);
refresh();
