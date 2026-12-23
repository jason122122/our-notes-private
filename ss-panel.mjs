import {HANEOKA,DIFFS,loadGameCatalog,createEngine,buildInventory,selectSongs,runSongs} from './ss-engine.mjs';
const $=s=>document.getElementById(s);
const fmt=n=>n==null?'—':Number(n).toLocaleString('en-US');
const rateFmt=n=>n==null?'待計算':Number(n.toFixed(1))+'%';
let state={snapshot:null,bundle:null,rows:[],busy:false,key:null,account:null,history:[],controller:null,generation:0,active:false,difficulty:3,error:'',catalog:null,stop:false};
const DB='our-notes-ss-v1';
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('results',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function dbAll(){const db=await database();try{return await new Promise((resolve,reject)=>{const q=db.transaction('results','readonly').objectStore('results').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}finally{db.close();}}
async function dbSave(record){const db=await database();try{await new Promise((resolve,reject)=>{const tx=db.transaction('results','readwrite');tx.objectStore('results').put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function sha(value){const bytes=new TextEncoder().encode(JSON.stringify(value));return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
function create(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function option(select,value,label){const o=create('option','',label);o.value=value;select.append(o);}
function summary(rows){return {stable:rows.filter(x=>x.rate===100).length,possible:rows.filter(x=>x.rate>0&&x.rate<100).length,zero:rows.filter(x=>x.proven&&x.rate===0).length,pending:rows.filter(x=>x.rate==null||(!x.proven&&x.rate===0)).length};}
function isVerified(x){return x?.proven===true;}
function bestHistorical(id){const row=state.bundle?.songs?.find(s=>Number(s.id)===id)??state.snapshot?.songs?.find(s=>Number(s.id)===id);return row?Math.max(0,Number(row.high??0),...(row.scores??[]).map(v=>Number(v??0))):null;}
function historicalKnown(id){const row=state.bundle?.songs?.find(s=>Number(s.id)===id)??state.snapshot?.songs?.find(s=>Number(s.id)===id);return !!row&&((row.scores??[]).some(v=>v!==null&&v!==undefined)||row.high>0);}
function updateComparison(){const el=$('ssCompare'),old=el.value;el.replaceChildren();option(el,'','不比較');for(const h of state.history.filter(x=>x.key!==state.key&&x.difficulty===state.difficulty&&x.account===state.account))option(el,h.key,h.label+' · '+summary(h.rows).stable+' 首穩定 SS');if(Array.from(el.options).some(o=>o.value===old))el.value=old;}
function compareText(){const base=state.history.find(r=>r.key===$('ssCompare').value);if(!base||!state.rows.length)return '';const m=new Map(base.rows.map(x=>[x.songId,x]));let up=0,down=0,now=0,old=0,matched=0;for(const r of state.rows){const b=m.get(r.songId);if(!r.proven||!b?.proven||r.rate==null||b.rate==null)continue;matched++;if(r.rate>b.rate)up++;if(r.rate<b.rate)down++;if(r.rate===100)now++;if(b.rate===100)old++;}return '比較 '+matched+' 首已驗證歌曲｜穩定 SS '+(now-old>=0?'+':'')+(now-old)+' 首｜達標率上升 '+up+' 首、下降 '+down+' 首'+(base.release!==state.catalog?.identity?.releaseId?'｜遊戲資料版本不同，變化可能包含規則更新':'');}
function render(){
 const snapshot=state.snapshot,rows=state.rows,s=summary(rows);
 $('ssState').textContent=state.busy?'SS 計算中 '+rows.length+'/'+(state.total??'…'):!snapshot?'需 Haneoka 存檔':state.error?'SS 計算有待處理':rows.length?'SS '+s.stable+' 首穩定':'尚未計算';
 $('ssSnapshot').textContent=snapshot?'Haneoka 存檔 '+snapshot.date+' · '+(snapshot.growth?.members?.length??0)+' 張團員／'+(snapshot.growth?.supports?.length??0)+' 張快照':'請匯入包含卡片養成的 Haneoka JSON';
 $('ssStart').disabled=state.busy||!snapshot;$('ssStop').hidden=!state.busy;$('ssDiff').disabled=state.busy;$('ssExport').disabled=!rows.length;
 $('ssStable').textContent=s.stable;$('ssPossible').textContent=s.possible;$('ssZero').textContent=s.zero;$('ssPending').textContent=s.pending+Math.max(0,(state.total??0)-rows.length);
 const verified=rows.filter(isVerified).length;
 $('ssStatus').textContent=state.busy?'搜尋中 '+rows.length+'/'+(state.total??'…')+' 首 · 已驗證 '+verified+' 首':state.error||(!snapshot?'此資料來源沒有卡片資料。請匯入 Haneoka JSON。':rows.length?'已完成 '+rows.length+' 首｜已驗證 '+verified+' 首'+(verified<rows.length?'｜未驗證結果不可視為不可能達標':''):'準備開始運算');
 $('ssStatus').classList.toggle('ss-error',!!state.error);$('ssProgressFill').style.width=state.total?Math.min(100,rows.length/state.total*100)+'%':'0%';
 $('ssCompareNote').textContent=compareText();
 if(!state.active)return;
 const filter=$('ssFilter').value,band=$('ssBand').value,search=$('ssSearch').value.trim().toLocaleLowerCase(),sort=$('ssSort').value;
 const shown=rows.filter(x=>{
  if(band!=='all'&&String(x.bandId)!==band)return false;if(search&&!x.title.toLocaleLowerCase().includes(search))return false;
  if(filter==='stable')return x.rate===100;if(filter==='possible')return x.rate>0&&x.rate<100;if(filter==='zero')return x.proven&&x.rate===0;if(filter==='pending')return !x.proven;
  if(filter==='unearned')return x.rate>0&&historicalKnown(x.songId)&&x.threshold!=null&&bestHistorical(x.songId)<x.threshold;return true;
 }).sort((a,b)=>sort==='mean'?(b.mean??-1)-(a.mean??-1):sort==='level'?(b.level??-1)-(a.level??-1):sort==='band'?a.bandId-b.bandId||(b.rate??-1)-(a.rate??-1):(b.rate??-1)-(a.rate??-1)||(b.mean??-1)-(a.mean??-1));
 $('ssCount').textContent='顯示 '+shown.length+' / '+rows.length+' 首';const list=$('ssRows');const opened=new Set(Array.from(list.querySelectorAll('details[open]')).map(x=>x.dataset.id));list.replaceChildren();
 const bands=Object.fromEntries((state.bundle?.bands??[]).map(b=>[b.id,b.name]));
 for(const x of shown){
  const d=create('details','ss-result');d.dataset.id=String(x.songId);d.open=opened.has(d.dataset.id);
  const head=create('summary'),title=create('div',''),name=create('span','ss-song-name',x.title);
  title.append(name,create('span','ss-song-meta',(bands[x.bandId]??'未分類')+' · '+DIFFS[x.difficulty]+' '+(x.level??'')+' · 平均 '+fmt(x.mean)));
  const stat=create('div','ss-numeric'),klass=x.rate===100?'ss-good':x.rate>0?'ss-mid':x.proven&&x.rate===0?'ss-bad':'';
  stat.append(create('span','ss-rate '+klass,x.rate===0&&!x.proven?'待驗證':rateFmt(x.rate)),create('span','ss-status',x.proven?'已驗證最佳':'未驗證最佳'));head.append(title,stat);d.append(head);
  const body=create('div','ss-result-body'),line=create('div','ss-score-line');
  const threshold=x.threshold,high=bestHistorical(x.songId),known=historicalKnown(x.songId),claim=threshold!=null&&known?(high>=threshold?'已取得 SS':'尚未取得 SS'):'歷史分數未能核對';
  for(const v of ['SS 門檻 '+fmt(threshold),'歷史最高 '+(known?fmt(high):'未知')+' · '+claim,'綜合力 '+fmt(x.power),'分數範圍 '+fmt(x.min)+' – '+fmt(x.max)])line.append(create('span','',v));body.append(line);
  if(x.error)body.append(create('p','ss-error',x.error));
  if(x.cards?.length){const grid=create('div','ss-team');x.cards.forEach((c,i)=>{
    const slot=create('div','ss-slot');slot.append(create('b','',i===0?'隊長 · '+c.memberCharacter:c.memberCharacter),create('span','',c.member+' (#'+c.memberId+')'));
    // Lazy images only on expanded cards; IDs and names remain usable without images.
    function image(path,alt){if(!path||!path.startsWith('/assets/'))return null;const img=create('img','ss-card-img');img.dataset.src=HANEOKA+path;img.alt=alt;img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.hidden=true);return img;}
    const a=image(c.memberImage,c.member);if(a)slot.append(a);slot.append(create('span','',c.snapId?'快照：'+c.snap+' (#'+c.snapId+')':'無快照'));const z=image(c.snapImage,c.snap);if(z)slot.append(z);grid.append(slot);
   });body.append(grid);}
  d.append(body);const showImages=()=>{if(d.open)for(const img of d.querySelectorAll('img[data-src]'))if(!img.src)img.src=img.dataset.src;};d.addEventListener('toggle',showImages);list.append(d);showImages();
 }
}
function stop(){state.controller?.abort();state.controller=null;state.generation++;state.busy=false;}
async function setSnapshot(snapshot,bundle){
 const identity=snapshot?.profileId??snapshot?.confirmedProfileId??null;
 const marker=snapshot?JSON.stringify([identity,snapshot.date,snapshot.savedMs,snapshot.growth]):null;
 if(marker===state.marker){state.bundle=bundle;render();return;}
 stop();state.marker=marker;state.snapshot=snapshot?.growth?snapshot:null;state.bundle=bundle;state.rows=[];state.history=[];state.key=null;state.error='';state.total=0;state.catalog=null;state.account=null;
 updateComparison();render();if(state.snapshot)await calculate(false);
}
async function calculate(force=false){
 if(!state.snapshot||state.busy)return;
 const generation=++state.generation,controller=new AbortController(),signal=controller.signal;
 state.controller=controller;state.busy=true;state.error='';state.rows=[];state.total=0;render();
 const valid=()=>generation===state.generation&&!signal.aborted;
 let engine;
 try{
  const {snapshot,difficulty}=state;
  const identity=snapshot.profileId??snapshot.confirmedProfileId;
  const account=identity?await sha(['intl',String(identity)]):null;
  if(!valid())return;state.account=account;
  const localKey=await sha(['v1',state.account,snapshot.savedMs??snapshot.date,snapshot.growth,difficulty,(snapshot.songs??[]).map(x=>x.id)]);
  // Local history is optional; private mode or storage limits do not block computation.
  let history=[];try{history=await dbAll();}catch{}
  if(!valid())return;
  state.history=history.filter(h=>state.account&&h.account===state.account).sort((a,b)=>b.storedAt-a.storedAt);
  state.key=localKey;updateComparison();
  const cached=history.find(h=>h.key===localKey);
  if(!force&&cached?.rows?.length&&cached.rows.every(r=>r.proven)){state.rows=cached.rows;state.total=cached.rows.length;state.catalog={identity:{releaseId:cached.release}};return;}
  $('ssStatus').textContent='載入 Haneoka 遊戲資料與計算引擎…';
  const catalog=await loadGameCatalog('intl',signal);if(!valid())return;
  state.catalog=catalog;
  const inventory=buildInventory(snapshot.growth,catalog),songs=selectSongs(catalog,snapshot,difficulty);state.total=songs.length;render();
  if(!songs.length)throw Error('此難度沒有可分析的樂曲');
  engine=await createEngine(catalog,signal);if(!valid())return;
  const rows=await runSongs({engine,inventory,catalog,songs,signal,batchSize:matchMedia('(max-width:760px)').matches?8:12,onProgress:(rows,total)=>{if(valid()){state.rows=rows;state.total=total;render();}}});
  if(!valid())return;state.rows=rows;
  // Do not store account UID or raw save, only hashed account and derived results.
  if(state.account){const record={key:localKey,account:state.account,label:snapshot.date,difficulty,release:catalog.identity.releaseId,rows,storedAt:Date.now()};
   try{await dbSave(record);if(valid()){state.history=[record,...state.history.filter(x=>x.key!==record.key)];updateComparison();}}catch{if(valid())state.error='計算完成，但此裝置的歷史儲存不可用。';}
  }
 }catch(e){if(valid())state.error='SS 計算失敗：'+(e?.message??String(e))+'。原始分析資料未變更，可重試。';}
 finally{engine?.dispose();if(valid()){state.busy=false;state.controller=null;render();}}
}
function openTab(active){state.active=active;$('ssReportTab').setAttribute('aria-selected',String(!active));$('ssAnalysisTab').setAttribute('aria-selected',String(active));$('ssPanel').hidden=!active;window.switchSSView?.(active);render();}
function exportCSV(){
 const q=x=>'"'+String(x??'').replaceAll('"','""')+'"';
 const data=[['歌名','樂曲ID','難度','SS達標率%','已驗證最佳','SS分數門檻','平均分','最低分','最高分','隊伍團員ID','隊伍快照ID'],...state.rows.map(r=>[r.title,r.songId,DIFFS[r.difficulty],r.rate==null?'':r.rate.toFixed(2),r.proven?'是':'否',r.threshold,r.mean,r.min,r.max,r.cards?.map(c=>c.memberId).join(' '),r.cards?.map(c=>c.snapId??'').join(' ')])];
 const blob=new Blob(['\uFEFF'+data.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=create('a');a.href=url;a.download='OurNotes_SS_'+DIFFS[state.difficulty]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('ssReportTab').addEventListener('click',()=>openTab(false));$('ssAnalysisTab').addEventListener('click',()=>openTab(true));
$('ssStart').addEventListener('click',()=>calculate(true));$('ssStop').addEventListener('click',()=>{stop();state.error='已停止計算；目前顯示已取得的隊伍。';render();});$('ssExport').addEventListener('click',exportCSV);
$('ssDiff').addEventListener('change',e=>{state.difficulty=Number(e.target.value);calculate(false);});for(const id of ['ssBand','ssFilter','ssSort','ssCompare'])$(id).addEventListener('change',render);$('ssSearch').addEventListener('input',render);
window.ssAnalysis={setSnapshot,clear(){stop();state.marker=null;state.snapshot=null;state.bundle=null;state.rows=[];state.history=[];state.total=0;state.error='';state.active=false;state.key=null;state.account=null;$('ssTabs').hidden=true;$('ssPanel').hidden=true;$('ssReportTab').setAttribute('aria-selected','true');$('ssAnalysisTab').setAttribute('aria-selected','false');render();},active:()=>state.active};
if(window.pendingSS){const args=window.pendingSS;delete window.pendingSS;setSnapshot(...args);}
