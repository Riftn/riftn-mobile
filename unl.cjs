const eng=process.env.ENG||'chromium';const pw=require('playwright');const K=process.env.K||'x';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const O=process.env.OUT||'out';
(async()=>{const b=await pw[eng].launch(eng==='webkit'?{headless:false}:{args:['--no-sandbox']});
const c=await b.newContext({viewport:{width:1280,height:720}});await require('./signed.cjs')(c);
await c.addInitScript(()=>{try{localStorage.setItem('post_should_mint','true');localStorage.setItem('dehub_connection_source','web3auth');localStorage.setItem('dehub_supabase_uid','x')}catch{}});
await c.addInitScript(()=>{const d=window.dispatchEvent;window.dispatchEvent=function(e){if(e.type==='dehub:wallet-unlock-required')console.log('unlock-event '+Math.round(performance.now())+' '+new Error().stack.replace(/https:..riftn.com.assets./g,'').replace(/\n\s*/g,' < '));return d.call(this,e)};const gi=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return k==='dehub_wallet'?'0xec4e2c7417f781b35d830671f013b3b91f29ba64':gi.call(this,k)}});
const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',String(e).slice(0,200)));p.on('console',m=>{if(/unlock|mint/i.test(m.text()))console.log('LOG',m.text().slice(0,900))});
const shot=n=>p.screenshot({path:`${O}/u-${eng}-${n}.png`}).catch(()=>{});
const info=async n=>console.log(n,JSON.stringify(await p.evaluate(()=>{const e=document.querySelector('[data-post-modal] [contenteditable]');if(!e)return null;const b=e.getBoundingClientRect(),at=document.elementFromPoint(b.x+20,b.y+15),a=document.activeElement;const o=[];for(let x=e;x;x=x.parentElement){const s=getComputedStyle(x);if(x.inert||x.getAttribute('aria-hidden')||s.pointerEvents==='none')o.push(x.tagName+(x.inert?' inert':'')+' ah='+x.getAttribute('aria-hidden')+' pe='+s.pointerEvents)}return {hit:at&&e.contains(at)?'editor':(at?.outerHTML||'').slice(0,200),act:a===e?'editor':a?.outerHTML.slice(0,140),txt:e.innerText,ce:e.contentEditable,o,dialogs:[...document.querySelectorAll('[role=dialog]')].map(d=>d.dataset.state+' '+(d.innerText||'').slice(0,40).replace(/\n/g,'|'))}})));
await p.goto('https://riftn.com/app',{waitUntil:'domcontentloaded',timeout:60000});await sleep(9000);
await p.locator('button[aria-label="Create"],a[aria-label="Create"]').first().click({timeout:8000});await sleep(1500);
await p.getByText(/^Post$/).first().click({timeout:5000});await sleep(2500);
await p.locator('[data-post-modal] input[type=file]').first().setInputFiles(process.env.IMG||'b.jpg');await sleep(4000);
await p.getByText('Done',{exact:true}).last().click({timeout:5000});await sleep(3000);await info('image');
await p.locator('[data-post-modal]').getByRole('button',{name:'Post',exact:true}).last().click({timeout:5000}).catch(e=>console.log(String(e).slice(0,300)));await sleep(4000);await info('posted');await shot('posted');
await p.keyboard.press('Escape');await sleep(3000);await info('escaped');await shot('escaped');
const ed=p.locator('[data-post-modal] [contenteditable]').first();
if(await ed.count()){await ed.click({timeout:4000}).catch(e=>console.log('click fail',String(e).slice(0,600)));await p.keyboard.type('hello',{delay:60});await info('typed');await shot('typed')}
for(const how of ['x','outside']){
await p.locator('[data-post-modal]').getByRole('button',{name:'Post',exact:true}).last().click({timeout:5000}).catch(e=>console.log(String(e).slice(0,300)));await sleep(3500);await info('again-'+how);
if(how==='x')await p.locator('[role=dialog]').last().getByRole('button',{name:/close/i}).first().click({timeout:4000}).catch(e=>console.log('nox',String(e).slice(0,200)));else await p.mouse.click(5,300);
await sleep(2500);await info('closed-'+how);if(await ed.count()){await ed.click({timeout:4000}).catch(e=>console.log('click fail',String(e).slice(0,900)));await p.keyboard.type(' '+how,{delay:60});await info('typed-'+how);await shot('typed-'+how)}}
await b.close()})().catch(e=>{console.log('FAIL',String(e).slice(0,400));process.exit(1)});
