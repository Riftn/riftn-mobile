process.env.DIST=process.env.DIST||'/home/user/w/web-signed/dist';
// signed-in look without any account: fake user, every write answered here, nothing sent with a login
const fs=require('fs');const me=JSON.parse(fs.readFileSync(__dirname+'/sg/me.json')).result;
const seen=new Map();
module.exports=async c=>{await c.addInitScript(m=>{window.__me=m;const g=Storage.prototype.getItem,w=Storage.prototype.setItem;Storage.prototype.getItem=function(k){if(String(k).startsWith('dehub_survey'))return 'true';if(/promot|badge-tier|badgeTier/i.test(k))return g.call(this,k);if(k==='dehub.theme')return m.T||'system';return g.call(this,k)};Storage.prototype.setItem=function(k,v){if(k!=='dehub.theme')w.call(this,k,v)};const L=(m.T||'').endsWith('-light'),n=(m.T||'system').replace(/-light$/,'');new MutationObserver(()=>{const h=document.documentElement;if(!h)return;if(h.dataset.theme!==n)h.dataset.theme=n;if(L&&h.dataset.systemTone!=='light')h.dataset.systemTone='light'}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-theme','data-system-tone']});if(location.hostname==='riftn.com')localStorage.setItem('dehub_token_expires_at',String(Date.now()+9e8))},{...me,T:process.env.THEME});
await require('./local.cjs')(c);
await c.route(u=>/riftn\.com\/_api|api\.dehub\.io|supabase\.co/.test(u.href),async r=>{const q=r.request();const u=new URL(q.url());
 const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
 if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
 const key=q.method()+' '+u.pathname;const hit=seen.get(key)||[0,0];hit[0]++;seen.set(key,hit);
 const fx=require('./sg/fx.cjs')(q.method(),u,q.postData(),me);if(fx!==undefined)return r.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(fx)});
 if(q.method()!=='GET'&&!/account_info\/batch/.test(u.pathname))return r.fulfill({status:200,headers:cors,contentType:'application/json',body:u.pathname.includes('/rest/v1/')?'[]':'{"success":true,"result":[]}'});
 const h={...q.headers()};if(!u.host.includes('supabase'))delete h.authorization;
 try{const x=await r.fetch({headers:h,timeout:15000});hit[1]=x.status();
  if(process.env.LOG&&x.status()>=400)console.log(x.status(),u.pathname+u.search.slice(0,60));
  return r.fulfill({response:x,headers:{...x.headers(),...cors}})}catch(e){return r.abort().catch(()=>{})}});};
module.exports.seen=seen;
