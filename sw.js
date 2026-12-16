
const VERSION="vgpmh-cloud-10";
const ASSETS=["./","index.html","db.js","app.js","cloud-auth.js","export.js","holidays.js","working-days.js","dashboard.js","census.js","resident.js","resident-catalog.js","ward-seed.js","ward.js","signatories.js","overtime.js","overtime-export.js","ot-form-styles.xml","ot-form-theme.xml","ot-form-drawing.xml","ot-form-logo.png","style.css","vgpmh.png","pgas.png","icon192.png","icon512.png","manifest.webmanifest"];

async function cacheApplication() {
  const cache=await caches.open(VERSION);
  for(const asset of ASSETS) {
    const url=new URL(asset,self.registration.scope);
    for(let attempt=0;attempt<3;attempt++) {
      try {
        const response=await fetch(url,{cache:"reload"});
        if(!response.ok) throw Error("Unable to cache "+asset+": "+response.status);
        await cache.put(url,response);
        break;
      } catch(error) {
        if(attempt===2) throw error;
      }
    }
  }
  await self.skipWaiting();
}
self.addEventListener("install",event=>event.waitUntil(cacheApplication()));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>
  Promise.all(keys.filter(key=>key.startsWith("vgpmh-cloud-")&&key!==VERSION).map(key=>caches.delete(key)))
).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=="GET" || url.origin!==location.origin) return;
  if(request.mode==="navigate") {
    event.respondWith(fetch(request).catch(()=>caches.match("./")));
  } else if(ASSETS.some(path=>new URL(path,self.registration.scope).href===url.href)) {
    event.respondWith(fetch(request).catch(()=>caches.match(request)));
  }
});
