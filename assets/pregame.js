'use strict';
const $=id=>document.getElementById(id);
const seedDays=new Set(['2026-12-12','2026-12-13']),url=new URL(location.href),pin=url.searchParams.get('slate');
let rolling=url.searchParams.get('window')==='24h';
let day=rolling?dateKey(Date.now()):validDay(pin)?pin:addDay(dateKey(Date.now()),1),version=0,slate=[],pool=[],books=new Map();
let automatic=true,onlyPriced=false,visible=10,scanning=false,loading=true,verified=false;
let attempted=new Map();
let cursor=0,frame=0,scheduleAt=0,pricesAt=0,researchAt=0,liveDay=dateKey(Date.now()),rebuilding=false;
function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s+'T12:00Z'))&&addDay(s,0)===s;}
function node(tag,cls='',txt=''){const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n;}
function put(p,tag,cls,txt){const n=node(tag,cls,txt);p.append(n);return n;}
function mark(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});}
async function json(path){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(path,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal});if(!r.ok)throw Error(String(r.status));return await r.json();}finally{clearTimeout(timer);}
}
async function workers(list,fn,n=3){
 let i=0;async function work(){while(i<list.length){const item=list[i++];await fn(item);}}
 await Promise.all(Array.from({length:Math.min(n,list.length)},work));
}
function fmtTime(t){return new Intl.DateTimeFormat('en-US',{timeZone:central,hour:'numeric',minute:'2-digit'}).format(t);}
function fmtDay(s){return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'}).format(Date.parse(s+'T12:00:00Z'));}
function gameLink(g){return 'game.html?day='+dateKey(g.start,'America/New_York').replaceAll('-','')+'&game='+encodeURIComponent(g.id);}
function statName(r){return r.stat.replace(/s$/,'');}
function propName(x){return x.side==='Yes'?'1+ '+statName(x.r):'0 '+x.r.stat;}
function keyOf(r){return [r.game,r.id,r.stat].join('/');}
function gameFor(r){return slate.find(g=>g.id===r.game);}
function sameEvent(a,b){return a&&b&&a.away.id===b.away.id&&a.home.id===b.home.id&&a.start===b.start;}
function viewGames(){return rolling?rollingGames(slate,Date.now()):slate;}
function candidates(){
 const ids=new Set(viewGames().map(g=>g.id));
 const now=Date.now();
 return pool.filter(r=>ids.has(r.game)&&scheduled(gameFor(r),now)&&!injured.has(injuryKey(gameFor(r),r))).map(r=>bestSide(r,verified&&injuryOK?(books.get(r.slug)||[]):[],now))
 .sort((a,b)=>Number(b.qualified)-Number(a.qualified)||(a.qualified?b.gap-a.gap:b.p-a.p)||b.r.n-a.r.n||a.r.name.localeCompare(b.r.name));
}
function ageTag(parent,q){
 const age=put(parent,'small','age','');age.dataset.stamp=q.stamp;
 age.textContent=Math.floor((Date.now()-q.stamp)/1000)+'s old';
}
function feature(x){
 const p=$('feature'),sig=x?JSON.stringify([keyOf(x.r),x.side,x.q?.p,x.q?.stamp,x.qualified,x.r.hits,x.r.n,day]):[loading,slate.length,day].join('/');
 if(p.dataset.key===sig)return;p.dataset.key=sig;p.replaceChildren();
 if(!x){put(p,'span','featureLabel','Pregame shortlist');put(p,'h2','',loading?'Scouting the slate…':'No upcoming pick');put(p,'p','featureNote',loading?'Checking the schedule and player game logs.':'Picks appear for scheduled games with sufficient player history.');return;}
 const {r,q}=x,g=gameFor(r);
 if(r.head){const img=put(p,'img','heroPortrait','');img.alt='';img.src=r.head;img.onerror=()=>img.remove();}
 const content=put(p,'div','featureText','');
 put(content,'span','featureLabel',x.qualified?'Best priced pick':'Pregame price target');
 put(content,'h2','',r.name);put(content,'p','heroProp',propName(x)+' · '+r.team);
 put(content,'p','matchLine',g.away.abbr+' at '+g.home.abbr+' · '+fmtTime(g.start)+' CT');
 const values=put(content,'div','values','');
 const primary=put(values,'div','','');put(primary,'small','',x.qualified?'Fresh exchange odds':'Target or better');put(primary,'b','',american(x.qualified?q.p:x.limit));
 if(x.qualified)ageTag(primary,q);
 const sample=put(values,'div','','');put(sample,'small','','Recent hits');put(sample,'b','',(x.side==='Yes'?r.hits:r.n-r.hits)+' / '+r.n);
 const trend=put(content,'div','trend','');trend.setAttribute('aria-label','Most recent games first. H means hit, M means miss.');
 for(const value of r.last){const hit=value!=null&&(x.side==='Yes'?value>=1:value<1);put(trend,'span',value==null?'':hit?'hit':'miss',value==null?'–':hit?'H':'M');}
 put(content,'small','trendLabel','Recent games · newest first');
 const link=put(content,'a','heroLink','Open matchup ↗');link.href=gameLink(g);
 const source=put(content,'a','heroLink logLink','ESPN game log ↗');source.href='https://www.espn.com/nhl/player/gamelog/_/id/'+encodeURIComponent(r.id);
}
function fixtures(games,all){
 const n=$('fixtures'),counts=new Map();
 for(const x of all)counts.set(x.r.game,(counts.get(x.r.game)||0)+1);
 const sig=JSON.stringify(games.map(g=>[g.id,g.start,g.state,g.status,coverageLine(g,counts.get(g.id)||0),$('matchFilter').value===g.id]));
 if(n.dataset.key===sig&&games.length)return;
 const focus=document.activeElement?.dataset.fixture;n.dataset.key=sig;n.replaceChildren();
 for(const g of games){
  const b=put(n,'button','fixture','');b.type='button';b.dataset.fixture=g.id;
  b.setAttribute('aria-pressed',String($('matchFilter').value===g.id));
  const top=put(b,'span','fixtureTop','');put(top,'b','',g.away.abbr+' @ '+g.home.abbr);
  put(top,'span','',g.state==='post'?'Final':g.state==='in'?'In play':fmtTime(g.start));
  put(b,'small','',coverageLine(g,counts.get(g.id)||0));
 }
 if(focus)Array.from(n.children).find(b=>b.dataset.fixture===focus)?.focus({preventScroll:true});
 if(!games.length)put(n,'p','',loading?'Checking schedule…':'No games in this window.');
}
function paint(){
 const games=viewGames(),all=candidates();
 catalogPanel(games);
 const chosen=$('matchFilter').value,filtered=all.filter(x=>!chosen||x.r.game===chosen);
 const rows=filtered.filter(x=>(!$('stat').value||x.r.stat===$('stat').value)&&(!onlyPriced||x.qualified));
 const today=dateKey(Date.now());
 $('edition').textContent=rolling?'Next 24 hours · '+fmtTime(Date.now())+' CT through '+fmtTime(Date.now()+horizonMs)+' CT '+dateKey(Date.now()+horizonMs):fmtDay(day)+' · Central time';
 for(const [id,d] of [['today',today],['tomorrow',addDay(today,1)]])$(id).setAttribute('aria-pressed',String(!rolling&&d===day));
 $('next24').setAttribute('aria-pressed',String(rolling));
 $('coverage').textContent=(games.length?games.length+' games · ':'')+all.filter(x=>x.qualified).length+' qualifying prices'+(loading?' · Loading slate':!verified?' · Schedule unverified':!injuryOK?' · Injury report unverified':rebuilding?' · Updating research':'');
 $('rescan').disabled=scanning||loading;$('resultCount').textContent=rows.length+' props';
 feature(filtered[0]);fixtures(games,all);
 const target=$('picks'),sig=JSON.stringify([day,rows.slice(0,visible).map(x=>[keyOf(x.r),x.side,x.q?.stamp,x.q?.p,x.limit,x.r.n,x.r.hits,x.qualified])]);
 if(target.dataset.key!==sig){
  const focus=document.activeElement?.dataset.prop;target.dataset.key=sig;const frag=document.createDocumentFragment();
  for(const x of rows.slice(0,visible)){
   const {r,q}=x,g=gameFor(r),tr=put(frag,'tr',x.qualified?'qualified':'',''),name=put(tr,'th','','');name.scope='row';
   const link=put(name,'a','name',r.name);link.href=gameLink(g);link.dataset.prop=keyOf(r);
   put(name,'small','',propName(x)+' · '+g.away.abbr+' @ '+g.home.abbr);
   put(tr,'td','sample',(x.side==='Yes'?r.hits:r.n-r.hits)+'/'+r.n);
   put(tr,'td','price',american(x.limit));
   const ask=put(tr,'td','price',q?american(q.p):'—');if(q)ageTag(ask,q);else put(ask,'small','','Awaiting quote');if(x.qualified)put(ask,'small','flag','Qualifies');
  }
  target.replaceChildren(frag);
  if(focus)Array.from(target.querySelectorAll('a')).find(a=>a.dataset.prop===focus)?.focus({preventScroll:true});
 }
 $('empty').hidden=rows.length>0;$('empty').textContent=loading||rebuilding?'Checking pregame research…':onlyPriced?'No fresh price currently meets the target. Choose All picks to see price targets.':'No upcoming props match this selection.';
 $('more').hidden=rows.length<=visible;
}
async function rebuild(v,subset){
 if(rebuilding||v!==version)return;rebuilding=true;mark();
 const researchGames=subset||viewGames().filter(g=>scheduled(g)),logs=new Map();
 const resolveLog=id=>{if(!logs.has(id))logs.set(id,json('https://site.web.api.espn.com/apis/common/v3/sports/hockey/nhl/athletes/'+encodeURIComponent(id)+'/gamelog'));return logs.get(id);};
 await workers(researchGames,async g=>{
  if(v!==version)return;
  attempted.set(g.id,Date.now());
  const rows=[];
  for(const p of g.players){
   if(v!==version)return;
   try{const row=research(g,p,await resolveLog(p.id),liveRefs.get(g.id)||{});if(row)rows.push(row);}catch{}
  }
  if(v!==version||!sameEvent(g,gameFor({game:g.id})))return;
  if(rows.length){const old=new Map(pool.filter(r=>r.game===g.id).map(r=>[keyOf(r),r.slug]));
   for(const row of rows)row.slug=liveRefs.has(g.id)?(liveRefs.get(g.id)[[row.team,cleanName(row.name),row.stat].join('/')]||''):(old.get(keyOf(row))||row.slug);
   pool=pool.filter(r=>r.game!==g.id).concat(rows);mark();}
 },3);
 if(v!==version)return;researchAt=Date.now();rebuilding=false;mark();scan();
}
async function scan(){
 if(scanning||!verified||document.hidden)return;
 const idsInView=new Set(viewGames().map(g=>g.id));
 const v=version,list=pool.filter(r=>idsInView.has(r.game)&&r.slug&&scheduled(gameFor(r))),ids=[...new Set(list.map(r=>r.slug))];if(!ids.length)return;
 scanning=true;pricesAt=Date.now();mark();
 const winners=candidates().filter(x=>x.qualified).slice(0,3).map(x=>x.r.slug);
 const batch=[...new Set([...winners,...Array.from({length:Math.min(12,ids.length)},(_,i)=>ids[(cursor+i)%ids.length])])];
 cursor=(cursor+Math.min(12,ids.length))%ids.length;
 await workers(batch,async slug=>{
  if(v!==version)return;
  try{
   const payload=await json(gateway+'/markets/'+encodeURIComponent(slug)+'/book');
   if(v===version)books.set(slug,parseDepth(payload,{slug}));
  }catch{if(v===version)books.delete(slug);}
  if(v===version){mark();scheduleCutoff();}
 },4);
 if(v===version){scanning=false;mark();scheduleCutoff();}
}
let schedulePending=false,injured=new Set(),injuryAt=0,injuryOK=false;
let cutoff;
function scheduleCutoff(){
 clearTimeout(cutoff);const now=Date.now(),ends=slate.map(g=>g.start).filter(t=>t>now);
 for(const rows of books.values())for(const q of rows)if(fresh(q.stamp,now))ends.push(q.stamp+60000);
 if(ends.length)cutoff=setTimeout(()=>{paint();scheduleCutoff();},Math.min(86400000,Math.min(...ends)-now));
}
async function injuries(v){
 if(injuryOK&&Date.now()-injuryAt<300000)return;
 try{
  const report=await json('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/injuries');
  const reportTime=Date.parse(report.timestamp);
  if(!Number.isFinite(reportTime)||Math.abs(Date.now()-reportTime)>86400000)throw Error('Old injury report');
  const flags=flaggedPlayers(report);if(v===version){injuryOK=true;injured=flags;injuryAt=Date.now();}
 }catch{if(v===version)injuryOK=false;}
}
async function sync(v,force=false){
 if(schedulePending||v!==version)return;schedulePending=true;
 try{
  const now=Date.now();
  const keys=rolling?[...new Set([...daysCovered(now,now+horizonMs,'America/New_York'),...daysCovered(now,now+horizonMs,central)])]:[day,addDay(day,1)];
  const [payloads]=await Promise.all([Promise.all(keys.map(d=>json(FEEDS.scoreboard+'?dates='+d.replaceAll('-','')))),injuries(v)]);
  if(payloads.some(p=>!Array.isArray(p.events)))throw Error('Incomplete schedule');
  const games=uniqueGames(payloads.flatMap(p=>listGames(p,rolling?null:day)));

  if(v!==version)return;
  pool=pool.filter(r=>sameEvent(slate.find(g=>g.id===r.game),games.find(g=>g.id===r.game)));
  slate=games;verified=true;
 }catch{if(v===version){verified=false;books.clear();}}
 if(v!==version)return;scheduleAt=Date.now();loading=false;schedulePending=false;mark();scheduleCutoff();
 if(verified){
  verifyCatalogs(v,force);scan();
  const now=Date.now(),missing=viewGames().filter(g=>scheduled(g,now)&&!pool.some(r=>r.game===g.id)&&now-(attempted.get(g.id)||0)>300000);
  if(!researchAt||now-researchAt>(pool.some(r=>r.slug)?1800000:300000))rebuild(v);
  else if(missing.length)rebuild(v,missing);
 }
}
async function start(d){
 day=d;const v=++version;pool=[];books=new Map();slate=[];cursor=0;verified=false;loading=true;scanning=false;rebuilding=false;schedulePending=false;researchAt=0;pricesAt=0;scheduleAt=0;visible=10;clearTimeout(cutoff);
 attempted=new Map();clearCoverage();paint();
 const now=Date.now(),keys=rolling?daysCovered(now,now+horizonMs,central):[d];
 await Promise.all(keys.filter(k=>seedDays.has(k)).map(async k=>{
  const [research,inventory]=await Promise.allSettled([json('data/'+k+'.json?v=9'),json('data/listings-'+k+'.json?v=9')]);
  if(v!==version)return;
  const seed=research.value;
  if(seed?.day===k){slate=uniqueGames([...slate,...seed.games]);pool.push(...seed.candidates);researchAt=Date.parse(seed.asOf);}
  if(inventory.value?.day===k)applyArchive(inventory.value);
  paint();
 }));
 if(v===version)sync(v);
}
let followTomorrow=!rolling&&!validDay(pin);
function choose(d,follow=false,next24=false){
 rolling=next24;followTomorrow=follow;const u=new URL(location.href);u.searchParams.delete('window');u.searchParams.delete('slate');if(rolling)u.searchParams.set('window','24h');else u.searchParams.set('slate',d);history.replaceState(null,'',u);start(d);
}
$('next24').onclick=()=>choose(dateKey(Date.now()),false,true);
$('today').onclick=()=>choose(dateKey(Date.now()));$('tomorrow').onclick=()=>choose(addDay(dateKey(Date.now()),1),true);
$('autoScan').onclick=()=>{automatic=!automatic;$('autoScan').setAttribute('aria-pressed',String(automatic));$('autoScan').textContent=automatic?'Auto on':'Auto off';if(automatic)sync(version);};
$('rescan').onclick=()=>sync(version,true);
$('matchFilter').onchange=()=>{visible=10;catalogLimit=30;paint();};
$('fixtures').onclick=e=>{
 const b=e.target.closest('button[data-fixture]');if(!b)return;
 $('matchFilter').value=b.dataset.fixture;visible=10;catalogLimit=30;$('catalogPanel').open=true;paint();$('matchFilter').focus();$('rankings').scrollIntoView({block:'start'});
};$('stat').onchange=()=>{visible=10;paint();};$('more').onclick=()=>{visible+=15;paint();};
for(const [id,only] of [['allPicks',false],['priced',true]])$(id).onclick=()=>{onlyPriced=only;visible=10;$('allPicks').setAttribute('aria-pressed',String(!only));$('priced').setAttribute('aria-pressed',String(only));paint();};
function tick(){
 if(document.hidden)return;
 const today=dateKey(Date.now());if(liveDay!==today){liveDay=today;if(rolling){choose(today,false,true);return;}if(followTomorrow){choose(addDay(today,1),true);return;}}
 paint();
 for(const t of document.querySelectorAll('[data-stamp]'))t.textContent=Math.floor((Date.now()-Number(t.dataset.stamp))/1000)+'s old';
 if(automatic&&!loading){if(Date.now()-scheduleAt>=60000)sync(version);else if(Date.now()-pricesAt>=10000)scan();}
}
setInterval(tick,1000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(automatic)sync(version);}});
start(day);
