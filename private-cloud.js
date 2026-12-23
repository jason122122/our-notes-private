import {firebaseConfig, OWNER_UID} from './firebase-config.js';
const $=id=>document.getElementById(id), ui=window.musicPrivateUI;
let auth,db,sdk,user=null,unsub=null,rows=[],selected=null,followLatest=true,busy=false,ready=false,generation=0,viewSeq=0,listSeq=0;
let cache=new Map(),pending=new Map(),legacyTask=null,metaWritable=true,projected=true,latestSignal=null,refreshing=null,refreshAgain=false;
const status=t=>{$('syncStatus').textContent=t;};
const valid=(g,u)=>g===generation&&user===u;
const coll=u=>sdk.collection(db,'owners',u.uid,'snapshots');
const reference=(u,id)=>sdk.doc(db,'owners',u.uid,'snapshots',id);
const query=u=>sdk.query(coll(u),sdk.orderBy('savedAt','desc'),sdk.limit(100));
const label=r=>(r.savedAt?new Date(r.savedAt).toLocaleString('zh-TW'):'同步中')+' ｜ '+r.sourceDate+' ｜ '+r.songCount+' 首';
function gate(on){
 $('login').hidden=on;$('logout').hidden=!on;$('syncStatus').hidden=!on;
 if(!on){ui.clear();$('welcome').hidden=true;$('historyBar').hidden=true;rows=[];selected=null;followLatest=true;}
 else $('welcome').hidden=false;
}
function controls(){for(const id of ['choose','replace','deleteRecord'])$(id).disabled=busy||!ready;$('refreshHistory').disabled=!user||busy;}
function setBusy(v){busy=v;controls();}
function metaOf(d){return ui.historyMeta(d);}
function parseMeta(s){try{const m=typeof s==='string'?JSON.parse(s):s;return m?.v===1&&['merged','haneoka','starmoe'].every(k=>m[k]===null||Number.isFinite(m[k]))&&(m.player===null||typeof m.player==='string')?m:null;}catch{return null;}}
function decodePayload(raw){const d=JSON.parse(raw);if(!Array.isArray(d.songs)||!Array.isArray(d.bands))throw Error('格式錯誤');return d;}
function fromSDK(doc){const d=doc.data();return {id:doc.id,savedAt:d.savedAt?.toMillis?.()??null,sourceDate:d.sourceDate??'日期不明',songCount:d.songCount??0,meta:parseMeta(d.historyMeta),metaStored:!!parseMeta(d.historyMeta)};}
function rememberDoc(doc,g,u){if(!valid(g,u)||!doc.exists())return null;const row=fromSDK(doc),d=decodePayload(doc.data().payload),m=metaOf(d);cache.set(row.id,d);const existing=rows.find(r=>r.id===row.id);if(existing)existing.meta=m;return {row,d,meta:m};}
function projectionRow(doc){const f=doc.fields??{},id=doc.name.split('/').at(-1);return {id,savedAt:f.savedAt?.timestampValue?Date.parse(f.savedAt.timestampValue):null,sourceDate:f.sourceDate?.stringValue??'日期不明',songCount:Number(f.songCount?.integerValue??0),meta:parseMeta(f.historyMeta?.stringValue),metaStored:!!parseMeta(f.historyMeta?.stringValue)};}
async function projectedList(u,g){
 // Field projection avoids transmitting the large JSON payload. The user's Firebase ID token preserves the existing Firestore rules.
 const token=await u.getIdToken();if(!valid(g,u))return null;
 const parent='projects/'+encodeURIComponent(firebaseConfig.projectId)+'/databases/(default)/documents/owners/'+encodeURIComponent(u.uid);
 const res=await fetch('https://firestore.googleapis.com/v1/'+parent+':runQuery',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:{select:{fields:['savedAt','sourceDate','songCount','historyMeta'].map(fieldPath=>({fieldPath}))},from:[{collectionId:'snapshots'}],orderBy:[{field:{fieldPath:'savedAt'},direction:'DESCENDING'}],limit:100}}),cache:'no-store'});
 if(!res.ok)throw Error('歷史摘要 HTTP '+res.status);
 const result=await res.json();if(!Array.isArray(result)||result.some(x=>x.error))throw Error('歷史摘要格式錯誤');
 return result.filter(x=>x.document).map(x=>projectionRow(x.document));
}
function refreshOptions(){const el=$('historySelect');el.replaceChildren();for(const row of rows){const opt=document.createElement('option');opt.value=row.id;opt.textContent=label(row);el.append(opt);}if(selected&&rows.some(r=>r.id===selected))el.value=selected;$('historyBar').hidden=!rows.length;}
function updateMetaMemory(id,d){const row=rows.find(r=>r.id===id);if(row)row.meta=metaOf(d);}
async function readSnapshot(id){
 const u=user,g=generation;if(!u||u.uid!==OWNER_UID||!rows.some(r=>r.id===id))return null;
 if(cache.has(id))return cache.get(id);
 if(pending.has(id))return pending.get(id);
 const task=(async()=>{const doc=await sdk.getDoc(reference(u,id));if(!valid(g,u))return null;if(!doc.exists())return null;return rememberDoc(doc,g,u)?.d??null;})();
 pending.set(id,task);try{return await task;}finally{if(pending.get(id)===task)pending.delete(id);}
}
async function show(id){
 if(!id||!user)return;const u=user,g=generation,v=++viewSeq;
 status('正在讀取選取的快照…');
 try{const d=await readSnapshot(id);if(!valid(g,u)||v!==viewSeq)return;if(!d)throw Error('此紀錄已不存在，請同步紀錄列表');
  selected=id;$('historySelect').value=id;ui.render(d,id);status((projected?'雲端同步完成 · 按需讀取':'相容模式 · 已讀取完整紀錄')+' ｜ '+rows.length+' 筆近期紀錄');
 }catch(e){if(valid(g,u)&&v===viewSeq){status('無法讀取這筆紀錄：'+e.message);ui.error('無法讀取這筆紀錄：'+e.message);}}
}
function showLatest(){followLatest=true;if(rows.length)return show(rows[0].id);}
async function backfillLegacy(entries,u,g){
 if(!entries.length||!metaWritable||!valid(g,u))return;
 // Only add a small derived metadata field. Payload, savedAt, and all historical snapshots remain untouched.
 try{const batch=sdk.writeBatch(db);for(const [id,meta] of entries)batch.update(reference(u,id),{historyMeta:JSON.stringify(meta)});await batch.commit();if(valid(g,u))for(const [id] of entries){const row=rows.find(r=>r.id===id);if(row)row.metaStored=true;}}
 catch(e){if(valid(g,u)){metaWritable=false;status('舊版摘要無法寫入（不影響歷史紀錄）；本次使用已讀資料核對。');}}
}
async function ensureHistoryMetadata(){
 const u=user,g=generation;if(!u||u.uid!==OWNER_UID)return;
 if(legacyTask)return legacyTask;
 const missing=rows.filter(r=>!r.meta||(metaWritable&&!r.metaStored));if(!missing.length)return;
 const ids=new Set(missing.map(r=>r.id));
 const task=(async()=>{
  status('首次整理舊快照摘要（僅讀取並新增日期索引，不改原始存檔）…');
  // Previously every login downloaded all payloads. For legacy rows we do the same only once to build exact source timestamps/account metadata.
  // For a small number of missing rows use individual reads instead.
  if(missing.filter(r=>!cache.has(r.id)).length>8){
   const snap=await sdk.getDocs(query(u));if(!valid(g,u))return;
   for(const doc of snap.docs)if(ids.has(doc.id)){try{rememberDoc(doc,g,u);}catch{/* Other valid snapshots are still usable. */}}
  }
  if(!valid(g,u))return;
  for(let i=0;i<missing.length;i+=6){
   if(!valid(g,u))return;
   await Promise.allSettled(missing.slice(i,i+6).map(async r=>{if(cache.has(r.id)){updateMetaMemory(r.id,cache.get(r.id));return;}await readSnapshot(r.id);}));
  }
  if(!valid(g,u))return;
  const entries=rows.filter(r=>ids.has(r.id)&&r.meta&&!r.metaStored).map(r=>[r.id,r.meta]);
  await backfillLegacy(entries,u,g);
  if(valid(g,u)&&metaWritable)status('舊快照摘要整理完成 ｜ '+rows.length+' 筆近期紀錄');
 })();
 legacyTask=task;try{await task;}finally{if(legacyTask===task)legacyTask=null;}
}
async function refreshList(queue=false,forceCompare=false){
 const u=user,g=generation;if(!u)return;
 if(refreshing){if(queue||forceCompare)refreshAgain=true;return refreshing;}
 const seq=++listSeq;
 const task=(async()=>{
  try{
   let next=null;try{next=await projectedList(u,g);if(!valid(g,u))return;projected=true;}
   catch(e){if(!valid(g,u))return;projected=false;const snap=await sdk.getDocs(query(u));if(!valid(g,u))return;next=snap.docs.map(doc=>{try{rememberDoc(doc,g,u);}catch{}return fromSDK(doc);});}
   if(!next||!valid(g,u)||seq!==listSeq)return;
   // In-memory cache is session-scoped. A projection refresh must not lose already-calculated legacy metadata.
   const keep=new Set(next.map(r=>r.id));for(const id of cache.keys())if(!keep.has(id))cache.delete(id);
   for(const row of next)if(cache.has(row.id))row.meta=metaOf(cache.get(row.id));
   rows=next;ready=true;controls();refreshOptions();
   const target=followLatest?rows[0]?.id:rows.some(r=>r.id===selected)?selected:rows[0]?.id;
   if(target){if(selected!==target)await show(target);else {refreshOptions();ui.updateHistory?.(forceCompare);status((projected?'雲端同步完成 · 按需讀取':'相容模式 · 完整讀取')+' ｜ '+rows.length+' 筆近期紀錄');}}
   else{ui.clear();$('welcome').hidden=false;selected=null;followLatest=true;status('雲端同步完成 ｜ 尚無紀錄');}
  }catch(e){if(valid(g,u)){ready=rows.length>0;controls();status('同步失敗：'+e.message+'，請按「同步紀錄」重試。');}}
 })();
 refreshing=task;try{await task;}finally{if(refreshing===task){refreshing=null;if(refreshAgain&&valid(g,u)){refreshAgain=false;void refreshList();}}}
}
function startSync(){
 const u=user,g=generation;if(!u)return;
 // Listen only to the latest complete record, not 100 payloads. Projection is refreshed when the newest ID changes.
 unsub=sdk.onSnapshot(sdk.query(coll(u),sdk.orderBy('savedAt','desc'),sdk.limit(1)),{includeMetadataChanges:true},snap=>{
  if(!valid(g,u)||snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
  const doc=snap.docs[0];if(doc){try{rememberDoc(doc,g,u);}catch{}}
  const signal=doc?doc.id+':'+(doc.data().savedAt?.toMillis?.()??''):'empty';
  if(signal!==latestSignal){latestSignal=signal;void refreshList(true);}
 },e=>{if(valid(g,u)){status('即時同步暫停：'+e.message);void refreshList();}});
}
window.privateCloud={
 ready:()=>!!user&&user.uid===OWNER_UID&&ready&&!busy,
 getHistory(){if(!user||user.uid!==OWNER_UID)return [];return rows.map(row=>({id:row.id,label:label(row),sourceDate:row.sourceDate,meta:row.meta}));},
 readSnapshot,ensureHistoryMetadata,
 async save(d){
  if(!this.ready())throw Error('請先登入或等待同步');const u=user,g=generation,payload=JSON.stringify(d);
  if(new TextEncoder().encode(payload).length>750000)throw Error('精簡資料超過 750 KB');
  setBusy(true);followLatest=true;status('正在儲存至雲端…');
  const ref=sdk.doc(coll(u)),record={payload,sourceDate:d.date,songCount:d.songs.length,savedAt:sdk.serverTimestamp()};
  try{
   // Use the same ID if legacy security rules reject the optional metadata field; no duplicate saves.
   if(metaWritable){try{await sdk.setDoc(ref,{...record,historyMeta:JSON.stringify(metaOf(d))});}catch(e){if(!valid(g,u)||e.code!=='permission-denied')throw e;metaWritable=false;await sdk.setDoc(ref,record);}}
   else await sdk.setDoc(ref,record);
   if(valid(g,u)){cache.set(ref.id,d);status('已儲存至雲端');await refreshList();if(valid(g,u)&&!rows.some(r=>r.id===ref.id))await refreshList();}
  }catch(e){if(valid(g,u))status('儲存失敗，未確認同步：'+e.message);throw e;}finally{if(valid(g,u))setBusy(false);}
 }
};
$('historySelect').addEventListener('change',()=>{followLatest=false;void show($('historySelect').value);});
$('latest').onclick=showLatest;$('refreshHistory').onclick=()=>refreshList(false,true);
$('deleteRecord').onclick=async()=>{if(!window.privateCloud.ready()||!selected)return;if(!confirm('確定永久刪除這筆雲端紀錄？'))return;const u=user,g=generation,id=selected;setBusy(true);try{followLatest=true;await sdk.deleteDoc(reference(u,id));if(valid(g,u)){cache.delete(id);await refreshList();if(valid(g,u)&&rows.some(r=>r.id===id))await refreshList();}}catch(e){if(valid(g,u))status('刪除失敗：'+e.message);}finally{if(valid(g,u))setBusy(false);}};
$('reset').addEventListener('click',()=>{selected=null;followLatest=false;viewSeq++;});
async function init(){
 if(firebaseConfig.projectId==='REPLACE_ME'||!OWNER_UID||OWNER_UID==='REPLACE_OWNER_UID'){$('authMessage').textContent='Firebase 專案設定尚未完成。';return;}
 try{
  const ver='13.4.0',url='https://www.gstatic.com/firebasejs/'+ver+'/';
  const [app,authSdk,fs]=await Promise.all([import(url+'firebase-app.js'),import(url+'firebase-auth.js'),import(url+'firebase-firestore.js')]);sdk=fs;const a=app.initializeApp(firebaseConfig);auth=authSdk.getAuth(a);db=fs.getFirestore(a);await authSdk.setPersistence(auth,authSdk.browserLocalPersistence);$('signIn').disabled=false;
  $('loginForm').onsubmit=async e=>{e.preventDefault();$('signIn').disabled=true;$('authMessage').textContent='登入中…';try{await authSdk.signInWithEmailAndPassword(auth,$('email').value,$('password').value);$('password').value='';}catch(e){$('authMessage').textContent='登入失敗：'+e.message;}finally{$('signIn').disabled=false;}};
  $('logout').onclick=()=>authSdk.signOut(auth).catch(e=>status('登出失敗：'+e.message));
  authSdk.onAuthStateChanged(auth,async u=>{++generation;++viewSeq;++listSeq;if(unsub){unsub();unsub=null;}user=null;cache=new Map();pending=new Map();legacyTask=null;refreshing=null;refreshAgain=false;latestSignal=null;metaWritable=true;projected=true;busy=false;ready=false;gate(false);controls();
   if(!u){if($('authMessage').textContent!=='此帳號沒有私人資料存取權。')$('authMessage').textContent='請使用你在 Firebase 建立的私人帳號登入。';return;}
   if(u.uid!==OWNER_UID){$('authMessage').textContent='此帳號沒有私人資料存取權。';await authSdk.signOut(auth);return;}
   user=u;gate(true);controls();status('正在讀取最新快照與歷史摘要…');startSync();
  });
 }catch(e){$('authMessage').textContent='Firebase 初始化失敗：'+e.message;}
}
init();
