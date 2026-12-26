// serves the local build on riftn.com inside the browser; data stays live
const fs=require('fs'),path=require('path');const D=process.env.DIST||'/home/user/w/riftn-web/dist';
const T={js:'text/javascript',css:'text/css',html:'text/html',json:'application/json',svg:'image/svg+xml',png:'image/png',webp:'image/webp',woff2:'font/woff2',jpg:'image/jpeg',mjs:'text/javascript',wasm:'application/wasm'};
module.exports=async c=>{await c.route('https://riftn.com/**',r=>{const q=r.request(),u=new URL(q.url());if(u.pathname.startsWith('/_api'))return r.fallback();
 const f=path.join(D,decodeURIComponent(u.pathname));
 if(u.pathname!=='/'&&fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({body:fs.readFileSync(f),contentType:T[f.split('.').pop()]||'application/octet-stream'});
 if(q.resourceType()==='document')return r.fulfill({body:fs.readFileSync(D+'/index.html'),contentType:'text/html'});
 if(u.pathname.startsWith('/assets/'))return r.fulfill({status:404,body:''});return r.fallback();});};
