const {webkit}=require('playwright');const {spawn}=require('child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const list=(process.env.CASES||'system-720,winter-720,immersive-720,system-560,hazy-720').split(',');
(async()=>{const b=await webkit.launch({headless:false});
for(const k of list){
 const [th,H]=k.split('-');process.env.THEME=th;const c=await b.newContext({viewport:{width:1280,height:+H}});
 await require('./signed.cjs')(c);
 await c.addInitScript(m=>{try{localStorage.setItem('post_should_mint',m)}catch{}},'true');
 const p=await c.newPage();p.on('pageerror',e=>console.log(k,'ERR',String(e).slice(0,200)));
 const shot=n=>p.screenshot({path:`out/${k}-${n}.png`}).catch(()=>{});
 const info=async n=>console.log(k,n,JSON.stringify(await p.evaluate(()=>{const e=document.querySelector('[data-post-modal] [contenteditable]');if(!e)return document.querySelector('[data-post-modal]')?.innerText.slice(0,200)??null;const b=e.getBoundingClientRect(),s=e.closest('[data-post-modal]').getBoundingClientRect(),at=document.elementFromPoint(b.x+20,b.y+15),a=document.activeElement;return {ed:[b.x,b.y,b.width,b.height].map(Math.round),sheet:[s.y,s.height].map(Math.round),hit:at&&e.contains(at)?'editor':(at?.outerHTML||'').slice(0,160),act:a===e?'editor':a?.outerHTML.slice(0,140),txt:e.innerText,us:getComputedStyle(e).webkitUserSelect||getComputedStyle(e).userSelect}})));
 try{
 await p.goto('https://riftn.com/app',{waitUntil:'domcontentloaded',timeout:60000});await sleep(12000);await shot(0);
 await p.locator('button[aria-label="Create"],a[aria-label="Create"]').first().click({timeout:8000});await sleep(1500);await shot('menu');
 await p.getByRole('menuitem',{name:/^Post$/}).first().click({timeout:5000}).catch(()=>p.getByText(/^Post$/).first().click({timeout:5000}));await sleep(3000);await info('open');
 const ed=p.locator('[data-post-modal] [contenteditable]').first();
 await p.locator('[data-post-modal] input[type=file]').first().setInputFiles('b.jpg');await sleep(5000);await shot('edit');
 await p.getByText('Done',{exact:true}).last().click({timeout:5000});await sleep(4000);await info('image');await shot('image');
 await ed.click({timeout:4000}).catch(e=>console.log(k,'click fail',String(e).slice(0,500)));await info('clicked');
 let rec;if(H==='720')rec=spawn('ffmpeg',['-loglevel','error','-y','-f','avfoundation','-framerate','30','-capture_cursor','0','-i','Capture screen 0:none','-t','9','-c:v','libx264','-crf','14',`out/${k}.mp4`],{stdio:['ignore','ignore','inherit']});
 if(rec)await sleep(2500);
 await p.keyboard.type('hello from here, a longer line to see',{delay:120});await info('typed');await shot('typed');
 const sw=p.locator('[data-post-modal] [role=switch]').first();await sw.click({timeout:4000}).catch(e=>console.log(k,'switch',String(e).slice(0,200)));await sleep(800);await info('switched');
 await ed.click({timeout:4000}).catch(e=>console.log(k,'click2 fail',String(e).slice(0,500)));await p.keyboard.type(' more',{delay:60});await info('typed2');await shot('typed2');
 if(rec)await sleep(2500);
 }catch(e){console.log(k,'FAIL',String(e).slice(0,500));await shot('fail')}
 await c.close()}
await b.close()})();
