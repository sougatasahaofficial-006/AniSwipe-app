const C='aniswipe-v1';
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||r.headers.has('apikey'))return; // never cache Supabase (per-user) responses

e.respondWith(fetch(r).then(res=>{const copy=res.clone();caches.open(C).then(c=>c.put(r,copy));return res}).catch(()=>caches.match(r)))});
