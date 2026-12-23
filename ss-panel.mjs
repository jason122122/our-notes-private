import {HANEOKA,DIFFS,loadGameCatalog,createEngine,buildInventory,selectSongs,runSongs,historicalScores,analyzeResults} from './ss-engine.mjs?v=2.22';
const $=s=>document.getElementById(s);
const fmt=n=>n==null?'—':Number(n).toLocaleString('en-US');
const rateFmt=n=>n==null?'待計算':Number(n.toFixed(1))+'%';
let state={snapshot:null,bundle:null,rows:[],busy:false,key:null,account:null,history:[],controller:null,generation:0,active:false,difficulty:3,error:'',catalog:null,checkingCache:false,fromCache:false};
const DB='our-notes-ss-v1';
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('results',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function dbAll(){const db=await database();try{return await new Promise((resolve,reject)=>{const q=db.transaction('results','readonly').objectStore('results').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}finally{db.close();}}
async function dbSave(record){const db=await database();try{await new Promise((resolve,reject)=>{const tx=db.transaction('results','readwrite');tx.objectStore('results').put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function sha(value){const bytes=new TextEncoder().encode(JSON.stringify(value));return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
function create(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function option(select,value,label){const o=create('option','',label);o.value=value;select.append(o);}
function summary(rows){return {stable:rows.filter(x=>x.rate===100).length,possible:rows.filter(x=>x.rate>0&&x.rate<100).length,zero:rows.filter(x=>x.proven&&x.rate===0).length,pending:rows.filter(x=>x.rate==null||(!x.proven&&x.rate===0)).length};}
function isVerified(x){return x?.proven===true;}
let historyScores=new Map();
function bestHistorical(id){return historyScores.get(id)??null;}
function historicalKnown(id){return historyScores.has(id);}
function gain(r){return historicalKnown(r.songId)&&r.meanTeam?.mean!=null?r.meanTeam.mean-bestHistorical(r.songId):null;}
const signed=n=>n==null?'—':(n>0?'+':'')+fmt(n);
function bandNames(){return Object.fromEntries((state.bundle?.bands??state.snapshot?.bands??[]).map(b=>[b.id,b.name]));}
function renderInsights(rows){
 const a=analyzeResults(rows,historyScores),ready=rows.length>0,avg=n=>a.comparable?fmt(Math.round(n/a.comparable)):'—';
 const values={ssEarned:a.earned,ssNewStable:a.stable,ssNewChance:a.possible,ssUnknown:a.unknown,ssImprove:a.improved,ssComparable:a.comparable,ssOldAvg:avg(a.oldTotal),ssNewAvg:avg(a.projectedTotal),ssDeltaAvg:a.comparable?signed(Math.round((a.projectedTotal-a.oldTotal)/a.comparable)):'—',ssRatingNow:fmt(a.currentRating),ssRatingTarget:a.meanCount?fmt(a.targetRating):'—',ssRatingDelta:a.meanCount?signed(a.targetRating-a.currentRating):'—'};
 for(const [k,v] of Object.entries(values))$(k).textContent=ready?v:'—';
 $('ssInsightNote').textContent=ready?'歷史分數未知 '+a.unknown+' 首；尚待判定 '+(a.pending+Math.max(0,(state.total??rows.length)-rows.length))+' 首。最高平均分完成 '+a.meanCount+'/'+(state.total||rows.length)+' 首（已驗證 '+a.meanProven+'）。'+(a.meanCount<(state.total||rows.length)?'目前 Rating 預估仍未完整。':''):'按「開始計算」後才會搜尋配隊結果';
 const root=$('ssRatingRows'),opened=new Set(Array.from(root.querySelectorAll('details[open]')).map(e=>e.dataset.band));root.replaceChildren();
 if(!ready)return;
 const names=bandNames();
 for(let band=1;band<=5;band++){
  const gs=a.groups.filter(g=>g.band===band),old=gs.reduce((v,g)=>v+g.current,0),next=gs.reduce((v,g)=>v+g.target,0);
  const d=create('details','ss-rating-band');d.dataset.band=String(band);d.open=opened.has(d.dataset.band);
  const head=create('summary');head.append(create('b','',names[band]??'樂團 '+band),create('span','ss-rating-value',fmt(old)+' → '+(a.meanCount?fmt(next):'—')+'  '+(a.meanCount?signed(next-old):'')));d.append(head);
  for(const g of gs){const line=create('div','ss-rating-slot');line.append(create('span','', '屬性 '+g.type+' · '+(g.oldSong??'分數未知')+' → '+(g.newSong??'待計算')),create('b','',fmt(g.current)+' → '+fmt(g.target)));d.append(line);}root.append(d);
 }
}
function updateComparison(){const el=$('ssCompare'),old=el.value;el.replaceChildren();option(el,'','不比較');for(const h of state.history.filter(x=>x.key!==state.key&&x.difficulty===state.difficulty&&x.account===state.account))option(el,h.key,h.label+' · '+summary(h.rows).stable+' 首穩定 SS');if(Array.from(el.options).some(o=>o.value===old))el.value=old;}
function compareText(){const base=state.history.find(r=>r.key===$('ssCompare').value);if(!base||!state.rows.length)return '';const m=new Map(base.rows.map(x=>[x.songId,x]));let up=0,down=0,now=0,old=0,matched=0;for(const r of state.rows){const b=m.get(r.songId);if(!r.proven||!b?.proven||r.rate==null||b.rate==null)continue;matched++;if(r.rate>b.rate)up++;if(r.rate<b.rate)down++;if(r.rate===100)now++;if(b.rate===100)old++;}return '比較 '+matched+' 首已驗證歌曲｜穩定 SS '+(now-old>=0?'+':'')+(now-old)+' 首｜達標率上升 '+up+' 首、下降 '+down+' 首'+(base.release!==state.catalog?.identity?.releaseId?'｜遊戲資料版本不同，變化可能包含規則更新':'');}
function render(){
 const snapshot=state.snapshot,rows=state.rows,s=summary(rows);
 $('ssState').textContent=state.busy?(state.stage==='mean'?'平均分':'SS')+' 計算中 '+(state.stage==='mean'?state.meanDone??0:rows.length)+'/'+(state.total||'…'):!snapshot?'需 Haneoka 存檔':state.error?'SS 計算有待處理':rows.length?'SS '+s.stable+' 首穩定':state.checkingCache?'查找本機快取':'待手動計算';
 $('ssSnapshot').textContent=snapshot?'Haneoka 存檔 '+snapshot.date+' · '+(snapshot.growth?.members?.length??0)+' 張團員／'+(snapshot.growth?.supports?.length??0)+' 張快照':'請匯入包含卡片養成的 Haneoka JSON';
 $('ssStart').textContent=state.busy?'計算中…':rows.length?'重新計算':'開始計算';$('ssStart').disabled=state.busy||!snapshot;$('ssStop').hidden=!state.busy;$('ssDiff').disabled=state.busy;$('ssExport').disabled=!rows.length;
 $('ssStable').textContent=s.stable;$('ssPossible').textContent=s.possible;$('ssZero').textContent=s.zero;$('ssPending').textContent=s.pending+Math.max(0,(state.total??0)-rows.length);
 const verified=rows.filter(isVerified).length;
 $('ssStatus').textContent=state.busy?(state.stage==='mean'?'最高平均分搜尋中 '+(state.meanDone??0):'SS 達標率搜尋中 '+rows.length)+'/'+(state.total||'…')+' 首 · SS 已驗證 '+verified+' 首':state.error||(!snapshot?'此資料來源沒有卡片資料。請匯入 Haneoka JSON。':rows.length?(state.fromCache?'本機快取 · ':'')+'SS 完成 '+rows.length+' 首｜已驗證 '+verified+' 首｜最高平均分 '+rows.filter(r=>r.meanTeam?.mean!=null).length+' 首'+(verified<rows.length?'｜未驗證結果不可視為不可能達標':''):state.checkingCache?'正在查找本機快取，不會連線 Haneoka…':'尚未計算。按「開始計算」才會載入 Haneoka 資料與引擎。');
 $('ssStatus').classList.toggle('ss-error',!!state.error);$('ssProgressFill').style.width=state.total?Math.min(100,(rows.length+(state.meanDone??0))/(2*state.total)*100)+'%':'0%';
 $('ssCompareNote').textContent=compareText();
 if(!state.active)return;
 renderInsights(rows);
 const filter=$('ssFilter').value,band=$('ssBand').value,search=$('ssSearch').value.trim().toLocaleLowerCase(),sort=$('ssSort').value;
 const shown=rows.filter(x=>{
  if(band!=='all'&&String(x.bandId)!==band)return false;if(search&&!x.title.toLocaleLowerCase().includes(search))return false;
  if(filter==='stable')return x.rate===100;if(filter==='possible')return x.rate>0&&x.rate<100;if(filter==='zero')return x.proven&&x.rate===0;if(filter==='pending')return !x.proven||!x.meanTeam?.proven;
  const missing=historicalKnown(x.songId)&&x.threshold!=null&&bestHistorical(x.songId)<x.threshold;
  if(filter==='unearned')return x.rate>0&&missing;if(filter==='newstable')return x.rate===100&&missing;if(filter==='newchance')return x.rate>0&&x.rate<100&&missing;
  if(filter==='earned')return historicalKnown(x.songId)&&x.threshold!=null&&bestHistorical(x.songId)>=x.threshold;
  if(filter==='unknown')return !historicalKnown(x.songId)||x.threshold==null;if(filter==='improve')return (gain(x)??0)>0;return true;
 }).sort((a,b)=>sort==='gain'?(gain(b)??-Infinity)-(gain(a)??-Infinity):sort==='mean'?(b.meanTeam?.mean??-1)-(a.meanTeam?.mean??-1):sort==='level'?(b.level??-1)-(a.level??-1):sort==='band'?a.bandId-b.bandId||(b.rate??-1)-(a.rate??-1):(b.rate??-1)-(a.rate??-1)||(b.mean??-1)-(a.mean??-1));
 $('ssCount').textContent='顯示 '+shown.length+' / '+rows.length+' 首';const list=$('ssRows');const opened=new Set(Array.from(list.querySelectorAll('details[open]')).map(x=>x.dataset.id));list.replaceChildren();
 const bands=bandNames();
 for(const x of shown){
  const d=create('details','ss-result');d.dataset.id=String(x.songId);d.open=opened.has(d.dataset.id);
  const head=create('summary'),title=create('div',''),name=create('span','ss-song-name',x.title);
  title.append(name,create('span','ss-song-meta',(bands[x.bandId]??'未分類')+' · '+DIFFS[x.difficulty]+' '+(x.level??'')+' · 最高平均 '+fmt(x.meanTeam?.mean)+(gain(x)>0?' · '+signed(gain(x)):'')));
  const stat=create('div','ss-numeric'),klass=x.rate===100?'ss-good':x.rate>0?'ss-mid':x.proven&&x.rate===0?'ss-bad':'';
  stat.append(create('span','ss-rate '+klass,x.rate===0&&!x.proven?'待驗證':rateFmt(x.rate)),create('span','ss-status',x.proven?'已驗證最佳':'未驗證最佳'));head.append(title,stat);d.append(head);
  const body=create('div','ss-result-body'),line=create('div','ss-score-line');
  const threshold=x.threshold,high=bestHistorical(x.songId),known=historicalKnown(x.songId),claim=threshold!=null&&known?(high>=threshold?'已取得 SS':'尚未取得 SS'):'歷史分數未能核對';
  for(const v of ['SS 門檻 '+fmt(threshold),'歷史最高 '+(known?fmt(high):'未知')+' · '+claim,'綜合力 '+fmt(x.power),'SS 配隊平均 '+fmt(x.mean),'SS 配隊範圍 '+fmt(x.min)+' – '+fmt(x.max),'最高平均 '+fmt(x.meanTeam?.mean)+(x.meanTeam?.proven?'（已驗證）':'（未驗證／待確認）'),'最高平均分隊伍範圍 '+fmt(x.meanTeam?.min)+' – '+fmt(x.meanTeam?.max),'可刷新 '+(gain(x)==null?'未知':fmt(Math.max(0,gain(x))))])line.append(create('span','',v));body.append(line);
  if(x.error)body.append(create('p','ss-error',x.error));
  function appendTeam(team,label){if(!team?.cards?.length)return;body.append(create('div','ss-team-heading',label));const grid=create('div','ss-team');team.cards.forEach((c,i)=>{
    const slot=create('div','ss-slot');slot.append(create('b','',i===0?'隊長 · '+c.memberCharacter:c.memberCharacter),create('span','',c.member+' (#'+c.memberId+')'));
    // Lazy images only on expanded cards; IDs and names remain usable without images.
    function image(path,alt){if(!path||!path.startsWith('/assets/'))return null;const img=create('img','ss-card-img');img.dataset.src=HANEOKA+path;img.alt=alt;img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.hidden=true);return img;}
    const a=image(c.memberImage,c.member);if(a)slot.append(a);slot.append(create('span','',c.snapId?'快照：'+c.snap+' (#'+c.snapId+')':'無快照'));const z=image(c.snapImage,c.snap);if(z)slot.append(z);grid.append(slot);
   });body.append(grid);}
  appendTeam(x,'SS 達標率最佳隊伍');
  if(x.meanTeam){const same=JSON.stringify(x.cards?.map(c=>[c.memberId,c.snapId]))===JSON.stringify(x.meanTeam.cards?.map(c=>[c.memberId,c.snapId]));if(same)body.append(create('p','ss-note','最高平均分配隊與 SS 配隊相同。'));else appendTeam(x.meanTeam,'最高平均分最佳隊伍 · '+fmt(x.meanTeam.mean));}
  d.append(body);const showImages=()=>{if(d.open)for(const img of d.querySelectorAll('img[data-src]'))if(!img.src)img.src=img.dataset.src;};d.addEventListener('toggle',showImages);list.append(d);showImages();
 }
}
function stop(){state.controller?.abort();state.controller=null;state.generation++;state.busy=false;state.checkingCache=false;}
async function setSnapshot(snapshot,bundle){
 const identity=snapshot?.profileId??snapshot?.confirmedProfileId??null;
 const marker=snapshot?JSON.stringify([identity,snapshot.date,snapshot.savedMs,snapshot.growth]):null;
 historyScores=historicalScores(snapshot,bundle);
 if(marker===state.marker){state.bundle=bundle;render();return;}
 stop();state.marker=marker;state.snapshot=snapshot?.growth?snapshot:null;state.bundle=bundle;state.rows=[];state.history=[];state.key=null;state.error='';state.total=0;state.meanDone=0;state.catalog=null;state.account=null;
 state.fromCache=false;updateComparison();render();if(state.snapshot)await restoreCached();
}
async function prepareLocal(valid){
 const {snapshot,difficulty}=state;
 const identity=snapshot.profileId??snapshot.confirmedProfileId;
 const account=identity?await sha(['intl',String(identity)]):null;
 if(!valid())return null;
 const localKey=await sha(['v2',account,snapshot.savedMs??snapshot.date,snapshot.growth,difficulty,(snapshot.songs??[]).map(x=>x.id)]);
 // Private browsing may have empty or unavailable IndexedDB. Never fall back to a network calculation.
 let history=[];try{history=await dbAll();}catch{}
 if(!valid())return null;
 state.account=account;state.history=history.filter(h=>account&&h.account===account).sort((a,b)=>b.storedAt-a.storedAt);
 state.key=localKey;updateComparison();
 return {snapshot,difficulty,localKey,cached:state.history.find(h=>h.key===localKey)};
}
async function restoreCached(){
 stop();state.rows=[];state.total=0;state.meanDone=0;state.error='';state.key=null;state.account=null;state.history=[];state.catalog=null;state.fromCache=false;
 updateComparison();
 if(!state.snapshot){render();return;}
 const generation=state.generation,valid=()=>generation===state.generation;
 state.checkingCache=true;render();
 try{
  const local=await prepareLocal(valid);
  if(!local||!valid())return;
  const cached=local.cached;
  if(cached?.rows?.length){state.rows=cached.rows;state.total=cached.rows.length;state.meanDone=cached.rows.filter(r=>r.meanTeam?.mean!=null).length;state.catalog={identity:{releaseId:cached.release}};state.fromCache=true;}
 }catch{/* Failed local reads must not trigger computation. */}
 finally{if(valid()){state.checkingCache=false;render();}}
}
// Invoked exclusively by the explicit Start / Recalculate button.
async function calculate(){
 if(!state.snapshot||state.busy)return;
 const generation=++state.generation,controller=new AbortController(),signal=controller.signal;
 state.controller=controller;state.busy=true;state.checkingCache=false;state.fromCache=false;state.error='';state.rows=[];state.total=0;state.meanDone=0;state.stage='ss';render();
 const valid=()=>generation===state.generation&&!signal.aborted;
 let engine;
 try{
  const local=await prepareLocal(valid);if(!local||!valid())return;
  const {snapshot,difficulty,localKey}=local;
  $('ssStatus').textContent='載入 Haneoka 遊戲資料與計算引擎…';
  const catalog=await loadGameCatalog('intl',signal);if(!valid())return;
  state.catalog=catalog;
  const inventory=buildInventory(snapshot.growth,catalog),songs=selectSongs(catalog,snapshot,difficulty);state.total=songs.length;render();
  if(!songs.length)throw Error('此難度沒有可分析的樂曲');
  engine=await createEngine(catalog,signal);if(!valid())return;
  const rows=await runSongs({engine,inventory,catalog,songs,signal,batchSize:matchMedia('(max-width:760px)').matches?8:12,onProgress:(rows,total)=>{if(valid()){state.rows=rows;state.total=total;render();}}});
  if(!valid())return;state.rows=rows;state.stage='mean';render();
  // Independent highest-mean objective; SS rate and highest mean may use different teams.
  const mergeMean=meanRows=>{const byId=new Map(meanRows.map(r=>[r.songId,r]));return rows.map(r=>({...r,meanTeam:byId.get(r.songId)??null}));};
  const meanRows=await runSongs({engine,inventory,catalog,songs,signal,objective:'mean',batchSize:matchMedia('(max-width:760px)').matches?8:12,onProgress:(arr)=>{if(valid()){state.meanDone=arr.length;state.rows=mergeMean(arr);render();}}});
  if(!valid())return;state.rows=mergeMean(meanRows);state.meanDone=meanRows.length;
  // Do not store account UID or raw save, only hashed account and derived results.
  if(state.account){const record={key:localKey,account:state.account,label:snapshot.date,difficulty,release:catalog.identity.releaseId,rows:state.rows,storedAt:Date.now()};
   try{await dbSave(record);if(valid()){state.history=[record,...state.history.filter(x=>x.key!==record.key)];updateComparison();}}catch{if(valid())state.error='計算完成，但此裝置的歷史儲存不可用。';}
  }
 }catch(e){if(valid())state.error='SS 計算失敗：'+(e?.message??String(e))+'。原始分析資料未變更，可重試。';}
 finally{engine?.dispose();if(valid()){state.busy=false;state.controller=null;render();}}
}
function openTab(active){state.active=active;$('ssReportTab').setAttribute('aria-selected',String(!active));$('ssAnalysisTab').setAttribute('aria-selected',String(active));$('ssPanel').hidden=!active;window.switchSSView?.(active);render();}
function exportCSV(){
 const q=x=>'"'+String(x??'').replaceAll('"','""')+'"';
 const data=[['歌名','樂曲ID','難度','SS達標率%','已驗證最佳','SS分數門檻','SS 配隊平均分','歷史最高分','最高平均分','平均配隊已驗證','預估可刷新分數','最低分','最高分','SS 隊伍團員ID','SS 隊伍快照ID','最高平均隊伍團員ID','最高平均隊伍快照ID','最高平均隊伍最低分','最高平均隊伍最高分'],...state.rows.map(r=>[r.title,r.songId,DIFFS[r.difficulty],r.rate==null?'':r.rate.toFixed(2),r.proven?'是':'否',r.threshold,r.mean,bestHistorical(r.songId),r.meanTeam?.mean,r.meanTeam?.proven?'是':'否',gain(r)==null?'':Math.max(0,gain(r)),r.min,r.max,r.cards?.map(c=>c.memberId).join(' '),r.cards?.map(c=>c.snapId??'').join(' '),r.meanTeam?.cards?.map(c=>c.memberId).join(' '),r.meanTeam?.cards?.map(c=>c.snapId??'').join(' '),r.meanTeam?.min,r.meanTeam?.max])];
 const blob=new Blob(['\uFEFF'+data.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=create('a');a.href=url;a.download='OurNotes_SS_'+DIFFS[state.difficulty]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('ssReportTab').addEventListener('click',()=>openTab(false));$('ssAnalysisTab').addEventListener('click',()=>openTab(true));
$('ssStart').addEventListener('click',()=>calculate());$('ssStop').addEventListener('click',()=>{stop();state.error='已停止計算；目前顯示已取得的隊伍。';render();});$('ssExport').addEventListener('click',exportCSV);
$('ssDiff').addEventListener('change',e=>{state.difficulty=Number(e.target.value);restoreCached();});for(const id of ['ssBand','ssFilter','ssSort','ssCompare'])$(id).addEventListener('change',render);$('ssSearch').addEventListener('input',render);
for(const button of document.querySelectorAll('[data-ss-filter]'))button.addEventListener('click',()=>{$('ssBand').value='all';$('ssSearch').value='';$('ssFilter').value=button.dataset.ssFilter;$('ssSort').value=button.dataset.ssFilter==='improve'?'gain':'rate';render();$('ssRows').scrollIntoView({block:'start',behavior:'smooth'});});
window.ssAnalysis={setSnapshot,clear(){stop();state.fromCache=false;historyScores=new Map();state.meanDone=0;state.marker=null;state.snapshot=null;state.bundle=null;state.rows=[];state.history=[];state.total=0;state.error='';state.active=false;state.key=null;state.account=null;$('ssTabs').hidden=true;$('ssPanel').hidden=true;$('ssReportTab').setAttribute('aria-selected','true');$('ssAnalysisTab').setAttribute('aria-selected','false');render();},active:()=>state.active};
if(window.pendingSS){const args=window.pendingSS;delete window.pendingSS;setSnapshot(...args);}
