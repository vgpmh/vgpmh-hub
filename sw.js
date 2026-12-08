const version="vgpmh-public-1";
self.addEventListener("install",event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll([
  "./","index.html","site.css","site.js","manifest.webmanifest","vgpmh.png","icon192.png","icon512.png"
])).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>key.startsWith("vgpmh-public-")&&key!==version).map(key=>caches.delete(key))
)).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET"||new URL(event.request.url).origin!==self.location.origin) return;
  event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)));
});
