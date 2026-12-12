'use strict';
let inventories=new Map(),liveRefs=new Map(),catalogAt=0,catalogPending=false,revision=0,catalogLimit=30;
const suppliers=[['exchange','Polymarket US'],['sportsbook','Bovada']];
function clearCoverage(){
 inventories=new Map();liveRefs=new Map();catalogAt=0;catalogPending=false;catalogLimit=30;revision++;
}
function setInventory(g,key,value){
 let entry=inventories.get(g.id);
 if(!entry||entry.start!==g.start||entry.home!==g.home.id||entry.away!==g.away.id){
  entry={start:g.start,home:g.home.id,away:g.away.id};inventories.set(g.id,entry);
 }
 value.count=value.rows?.reduce((sum,group)=>sum+group[3].length,0);
 entry[key]=value;revision++;
}
function savedInventory(g){
 const e=inventories.get(g.id);
 return e&&e.start===g.start&&e.home===g.home.id&&e.away===g.away.id?e:{};
}
function applyArchive(pack){
 for(const g of slate){
  const e=pack.games?.[g.id];
  if(!e||g.start!==e.start||g.away.id!==e.away||g.home.id!==e.home)continue;
  for(const [key] of suppliers)if(e[key])setInventory(g,key,{...e[key],archived:true});
 }
}
async function queryExchange(g){
 let failed=false;
 for(const slug of slugsFor(g)){
  try{
   const rows=exchangeInventory((await json(gateway+'/events/slug/'+slug)).event,g);
   if(rows!==null)return rows;
   failed=true;
  }catch(e){if(e.message!=='404')failed=true;}
 }
 if(failed)throw Error('Exchange catalog unavailable');
 return [];
}
async function verifyCatalogs(v,force=false){
 if(v!==version||catalogPending||(!force&&Date.now()-catalogAt<300000))return;
 catalogPending=true;
 const games=viewGames().filter(g=>scheduled(g));
 function publish(g,key,rows){
  if(v!==version||!sameEvent(g,gameFor({game:g.id})))return;
  if(rows===null){const old=savedInventory(g)[key];setInventory(g,key,{...old,failed:true});}
  else setInventory(g,key,{at:new Date().toISOString(),rows:compactListings(rows)});
  mark();
 }
 await Promise.all([
  (async()=>{
   try{
    const feed=parseOdds(await json(FEEDS.odds));
    for(const g of games)publish(g,'sportsbook',bookFixture(feed,g)?.rows||[]);
   }catch{for(const g of games)publish(g,'sportsbook',null);}
  })(),
  workers(games,async g=>{
   if(v!==version)return;
   try{
    const rows=await queryExchange(g);
    if(v!==version||!sameEvent(g,gameFor({game:g.id})))return;
    const refs=refsFrom(rows);liveRefs.set(g.id,refs);
    for(const r of pool)if(r.game===g.id)r.slug=refs[[r.team,cleanName(r.name),r.stat].join('/')]||'';
    publish(g,'exchange',rows);
   }catch{publish(g,'exchange',null);}
  })
 ]);
 if(v===version){catalogAt=Date.now();catalogPending=false;mark();}
}
function checkedAt(value){
 if(!value?.at)return value?.failed?'Check failed':'Checking…';
 const stamp=new Intl.DateTimeFormat('en-US',{timeZone:central,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(Date.parse(value.at));
 return (value.failed?'Update failed · last check ':value.archived?'Saved check ':'Checked ')+stamp+' CT';
}
function coverageLine(g,n){
 const e=savedInventory(g);
 return n+' researched · '+suppliers.map(([key,label])=>label+' '+(e[key]?.count??'…')).join(' / ');
}
function catalogPanel(games){
 const select=$('matchFilter'),sig=JSON.stringify(games.map(g=>[g.id,g.start]));
 if(select.dataset.games!==sig){
  const previous=select.value;select.replaceChildren(new Option('All matchups',''));
  for(const g of games)select.add(new Option(g.away.abbr+' @ '+g.home.abbr,g.id));
  select.value=games.some(g=>g.id===previous)?previous:'';select.dataset.games=sig;
 }
 const g=games.find(g=>g.id===select.value),body=$('catalogBody'),k=[select.value,revision,catalogLimit].join('/');
 if(body.dataset.key===k)return;body.dataset.key=k;body.replaceChildren();
 if(!g){put(body,'p','','Select a matchup to inspect its player listings from each provider.');return;}
 const entry=savedInventory(g),context=put(body,'div','sourceCards','');
 for(const [key,label] of suppliers){
  const source=entry[key],p=put(context,'p','','');
  put(p,'b','',label+' · '+(source?.count==null?'Unverified':source.count+' listed'));
  put(p,'small','',checkedAt(source));
 }
 const desk=put(body,'a','catalogDesk','Open '+g.away.abbr+' @ '+g.home.abbr+' game desk ↗');desk.href=gameLink(g);
 const listings=suppliers.flatMap(([key,label])=>(entry[key]?.rows||[]).map(group=>({label,group})));
 if(!listings.length){put(body,'p','',suppliers.every(([key])=>entry[key]?.count===0)?'Neither provider listed supported player props at the checks shown.':'No verified player listings available for this matchup.');return;}
 put(body,'p','catalogNote','Catalog entries show posted selections. The ranked board checks exchange prices separately.');
 const list=put(body,'ul','listingRows','');
 for(const {label,group:[player,team,market,lines]} of listings.slice(0,catalogLimit)){
  const li=put(list,'li','','');put(li,'b','',player+' · '+team);put(li,'span','',market+' · '+lines.join(', '));put(li,'small','',label);
 }
 if(listings.length>catalogLimit){
  const b=put(body,'button','','Show more listings');b.onclick=()=>{catalogLimit+=40;catalogPanel(games);body.querySelector('button')?.focus({preventScroll:true});};
 }
}
