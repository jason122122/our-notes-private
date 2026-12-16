import {firebaseConfig, OWNER_UID} from './firebase-config.js';
const $=id=>document.getElementById(id), ui=window.musicPrivateUI;
let auth, db, sdk, user=null, unsub=null, rows=[], selected=null, followLatest=true, busy=false, generation=0;
const status=t=>{$('syncStatus').textContent=t;};
function gate(on){
  $('login').hidden=on; $('logout').hidden=!on; $('syncStatus').hidden=!on;
  if(!on){ui.clear();$('welcome').hidden=true;$('historyBar').hidden=true;rows=[];selected=null;followLatest=true;}
  else $('welcome').hidden=false;
}
function setBusy(v){busy=v;for(const id of ['choose','replace','deleteRecord'])$(id).disabled=v;}
function show(row){if(!row)return;try{const d=JSON.parse(row.data().payload);if(!Array.isArray(d.songs)||!Array.isArray(d.bands))throw Error('格式錯誤');ui.render(d,row.id);selected=row.id;$('historySelect').value=row.id;}catch(e){status('無法讀取這筆紀錄：'+e.message);}}
function refreshOptions(){const el=$('historySelect');el.replaceChildren();for(const row of rows){const d=row.data();const opt=document.createElement('option');opt.value=row.id;opt.textContent=(d.savedAt?.toDate?.().toLocaleString('zh-TW')??'同步中')+' ｜ '+d.sourceDate+' ｜ '+d.songCount+' 首';el.append(opt);} $('historyBar').hidden=!rows.length;}
function showLatest(){followLatest=true;if(rows.length)show(rows[0]);}
function snapshots(){const token=++generation;const q=sdk.query(sdk.collection(db,'owners',user.uid,'snapshots'),sdk.orderBy('savedAt','desc'),sdk.limit(100));unsub=sdk.onSnapshot(q,{includeMetadataChanges:true},snap=>{if(token!==generation)return;rows=snap.docs;refreshOptions();const row=followLatest?rows[0]:rows.find(x=>x.id===selected);if(row){if(selected!==row.id||!$('frame').srcdoc)show(row);else {$('historySelect').value=row.id;ui.updateHistory?.();}}else if(rows.length){showLatest();}else{ui.clear();$('welcome').hidden=false;selected=null;} status(snap.metadata.hasPendingWrites?'正在同步…':snap.metadata.fromCache?'目前為快取資料，尚未連上雲端':'雲端同步完成 ｜ '+rows.length+' 筆近期紀錄');},e=>{if(token===generation){status('同步失敗：'+e.message);ui.clear();$('welcome').hidden=false;$('historyBar').hidden=true;rows=[];selected=null;}});}
window.privateCloud={ready:()=>!!user&&user.uid===OWNER_UID&&!busy,getHistory(){if(!user||user.uid!==OWNER_UID)return [];return rows.map(row=>{const d=row.data();return {id:row.id,label:(d.savedAt?.toDate?.().toLocaleString('zh-TW')??'同步中')+' ｜ '+d.sourceDate+' ｜ '+d.songCount+' 首'};});},readSnapshot(id){if(!user||user.uid!==OWNER_UID)return null;const row=rows.find(r=>r.id===id);return row?JSON.parse(row.data().payload):null;},async save(d){if(!this.ready())throw Error('請先登入或等待同步');const owner=user.uid;const payload=JSON.stringify(d);if(new TextEncoder().encode(payload).length>750000)throw Error('精簡資料超過 750 KB');setBusy(true);followLatest=true;status('正在儲存至雲端…');try{await sdk.addDoc(sdk.collection(db,'owners',owner,'snapshots'),{payload,sourceDate:d.date,songCount:d.songs.length,savedAt:sdk.serverTimestamp()});if(user?.uid===owner)status('已儲存至雲端');}catch(e){if(user?.uid===owner)status('儲存失敗，未確認同步：'+e.message);throw e;}finally{setBusy(false);}}};
$('historySelect').addEventListener('change',()=>{followLatest=false;show(rows.find(r=>r.id===$('historySelect').value));});$('latest').onclick=showLatest;
$('deleteRecord').onclick=async()=>{if(!window.privateCloud.ready()||!selected)return;if(!confirm('確定永久刪除這筆雲端紀錄？'))return;const row=rows.find(r=>r.id===selected);if(!row)return;setBusy(true);try{followLatest=true;await sdk.deleteDoc(row.ref);}catch(e){status('刪除失敗：'+e.message);}finally{setBusy(false);}};
$('reset').addEventListener('click',()=>{selected=null;followLatest=false;});
async function init(){
 if(firebaseConfig.projectId==='REPLACE_ME'||!OWNER_UID||OWNER_UID==='REPLACE_OWNER_UID'){ $('authMessage').textContent='Firebase 專案已填入。請先在 Authentication 建立你的帳號，再依 README 填入 UID 並發布 Firestore 規則。';return;}
 try{const ver='13.4.0',url='https://www.gstatic.com/firebasejs/'+ver+'/';const [app,authSdk,fs]=await Promise.all([import(url+'firebase-app.js'),import(url+'firebase-auth.js'),import(url+'firebase-firestore.js')]);sdk=fs;const a=app.initializeApp(firebaseConfig);auth=authSdk.getAuth(a);db=fs.getFirestore(a);await authSdk.setPersistence(auth,authSdk.browserLocalPersistence);$('signIn').disabled=false;
 $('loginForm').onsubmit=async e=>{e.preventDefault();$('signIn').disabled=true;$('authMessage').textContent='登入中…';try{await authSdk.signInWithEmailAndPassword(auth,$('email').value,$('password').value);$('password').value='';}catch(e){$('authMessage').textContent='登入失敗：'+e.message;}finally{$('signIn').disabled=false;}};
 $('logout').onclick=()=>authSdk.signOut(auth).catch(e=>status('登出失敗：'+e.message));
 authSdk.onAuthStateChanged(auth,async u=>{++generation;if(unsub){unsub();unsub=null;}user=null;gate(false);if(!u){if($('authMessage').textContent!=='此帳號沒有私人資料存取權。')$('authMessage').textContent='請使用你在 Firebase 建立的私人帳號登入。';return;}if(u.uid!==OWNER_UID){$('authMessage').textContent='此帳號沒有私人資料存取權。';await authSdk.signOut(auth);return;}user=u;gate(true);status('正在讀取雲端紀錄…');snapshots();});
 }catch(e){$('authMessage').textContent='Firebase 初始化失敗：'+e.message;}
}
init();
