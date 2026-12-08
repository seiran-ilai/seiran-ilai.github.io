/* 艾奧傑亞證券交易所：Service Worker
   只快取本站的靜態檔（HTML／CSS／JS／圖示），讓第二次開啟更快、離線也打得開外框。
   行情資料（GitHub snapshot、Universalis）一律不經過這裡，仍由網頁即時抓取。
   - 頁面本身（HTML）：先上網抓最新版，失敗才用快取 → 發布新版後重新整理就會生效
   - 帶 ?v= 版本號的 CSS／JS：版本號不變內容就不變，直接用快取；換版本號時順便刪掉舊版
   - 其他本站檔案：先上網，失敗才用快取 */
const CACHE='aex-static-v1';

self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(
  caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('aex-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())
));

async function networkFirst(req){
  const c=await caches.open(CACHE);
  try{
    const r=await fetch(req);
    if(r.ok)c.put(req,r.clone());
    return r;
  }catch(e){
    const hit=await c.match(req,{ignoreSearch:req.mode==='navigate'});
    if(hit)return hit;
    throw e;
  }
}
async function cacheFirst(req){
  const c=await caches.open(CACHE);
  const hit=await c.match(req);
  if(hit)return hit;
  const r=await fetch(req);
  if(r.ok){
    // 同一個檔案只留最新版本號
    const path=new URL(req.url).pathname;
    for(const k of await c.keys())if(new URL(k.url).pathname===path)c.delete(k);
    c.put(req,r.clone());
  }
  return r;
}

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const u=new URL(req.url);
  if(u.origin!==location.origin)return;               // 行情、圖示等外部請求不處理
  if(req.mode==='navigate'){e.respondWith(networkFirst(req));return}
  if(u.searchParams.has('v')){e.respondWith(cacheFirst(req));return}
  e.respondWith(networkFirst(req));
});
