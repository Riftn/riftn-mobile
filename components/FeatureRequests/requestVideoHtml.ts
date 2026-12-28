export const html = String.raw`<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}
body{margin:0;background:#101114;color:white;font:15px system-ui;display:flex;flex-direction:column;height:100dvh;padding:14px;gap:12px;color-scheme:dark}
header,footer,label{display:flex;gap:12px;align-items:center;justify-content:space-between}
button,select{font:inherit;border:none;background:#303239;border-radius:20px;padding:9px 14px;color:white}
#save{background:white;color:black;font-weight:600}
:disabled{opacity:.45}
main{min-height:0;flex:1;display:grid;place-items:center;background:black;overflow:hidden}
video{width:100%;height:100%;object-fit:cover;display:block}
fieldset{border:0;margin:0;padding:0;display:grid;gap:10px}
input[type=range]{flex:1;min-width:40px;accent-color:white}
output{font-variant-numeric:tabular-nums;min-width:6ch;text-align:right}
</style>
<header><button id="cancel">×</button><strong id="title"></strong><button id="save" disabled>✓</button></header>
<main><div id="frame"><video playsinline preload="auto"></video></div></main>
<fieldset disabled>
<label><span id="from"></span><input id="start" type="range" min="0" step="0.01" value="0"><output></output></label>
<label><span id="to"></span><input id="end" type="range" min="0" step="0.01"><output></output></label>
<footer>
<button id="play">▶</button>
<select id="crop"><option value="0"></option><option value="1">1:1</option><option value="0.5625">9:16</option><option value="1.77777778">16:9</option></select>
<label><input id="mute" type="checkbox"><span id="sound"></span></label>
</footer>
</fieldset>
<div role="status" id="status"></div>
<script>
const $ = id => document.getElementById(id);
const video = document.querySelector('video'), controls = document.querySelector('fieldset');
const start = $('start'), end = $('end'), crop = $('crop'), mute = $('mute');
const bridge = window.ReactNativeWebView;
const send = message => bridge ? bridge.postMessage(JSON.stringify(message)) : parent.postMessage(message, '*');
let labels, recorder, source, audio, target, drawing, watchdog, failed = false;
let input = [], result, offset = 0;
function fail() {
  failed = true;
  clearTimeout(watchdog);
  cancelAnimationFrame(drawing);
  video.pause();
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  $('status').textContent = labels?.error || '⚠';
  controls.disabled = $('save').disabled = true;
}
function load(file, strings) {
  labels = strings;
  for (const key of ['cancel','title','save','from','to','sound']) $(key).textContent = labels[key];
  crop.options[0].textContent = labels.original;
  crop.setAttribute('aria-label', labels.crop);
  $('play').setAttribute('aria-label', labels.play);
  video.src = URL.createObjectURL(file);
}
if (!bridge) addEventListener('message', e => {
  if (e.source === parent && !labels && e.data?.file instanceof Blob) load(e.data.file, e.data.labels);
});
function receive(data, type, strings) {
  if (data) input.push(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
  if (!type) return send({next:true});
  load(new Blob(input, {type}), strings);
  input = [];
}
async function writeNext() {
  if (offset >= result.size) return send({done:true});
  const reader = new FileReader();
  reader.onload = () => send({chunk:reader.result.split(',')[1]});
  reader.onerror = fail;
  reader.readAsDataURL(result.slice(offset, offset + 393216));
  offset += 393216;
}
function resize() {
  const box = document.querySelector('main');
  const ratio = +crop.value || video.videoWidth / video.videoHeight;
  const width = Math.min(box.clientWidth, box.clientHeight * ratio);
  $('frame').style.cssText = 'width:'+width+'px;height:'+width/ratio+'px';
}
function times() {
  for (const slider of [start,end]) slider.nextElementSibling.value = (+slider.value).toFixed(2)+'s';
}
video.onerror = fail;
video.onloadedmetadata = () => {
  if (video.duration === Infinity) {
    video.onseeked = () => {
      video.onseeked = null;
      video.currentTime = 0;
      if (Number.isFinite(video.duration)) video.onloadedmetadata(); else fail();
    };
    video.currentTime = 1e9;
    return;
  }
  if (!Number.isFinite(video.duration) || !video.duration || !video.videoWidth) return fail();
  end.max = start.max = video.duration;
  end.value = video.duration;
  resize(); times();
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return fail();
  controls.disabled = $('save').disabled = false;
};
window.onresize = crop.onchange = resize;
mute.onchange = () => {video.muted = mute.checked};
for (const slider of [start,end]) slider.oninput = () => {
  video.pause();
  const gap = Math.min(.1, video.duration);
  if (slider === start) start.value = Math.min(+start.value, +end.value-gap);
  else end.value = Math.max(+end.value, +start.value+gap);
  video.currentTime = Math.max(0,+slider.value - (slider === end ? .03 : 0));
  times();
};
$('cancel').onclick = () => send({cancel:true});
$('play').onclick = () => {
  if (!video.paused) return video.pause();
  if (video.currentTime < +start.value || video.currentTime >= +end.value-.05) video.currentTime = +start.value;
  video.play().catch(fail);
};
video.onplay = () => $('play').textContent = 'Ⅱ';
video.onpause = () => $('play').textContent = '▶';
video.ontimeupdate = () => { if (!recorder && video.currentTime >= +end.value) video.pause(); };
$('save').onclick = async () => {
  controls.disabled = $('save').disabled = true;
  video.pause();
  try {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    const w = video.videoWidth, h = video.videoHeight, ratio = +crop.value || w/h;
    const sw = Math.min(w,h*ratio), sh = sw/ratio;
    const scale = Math.min(1,1920/Math.max(sw,sh));
    canvas.width = 2*Math.round(sw*scale/2);
    canvas.height = 2*Math.round(sh*scale/2);
    const stream = canvas.captureStream(30);
    if (!mute.checked) {
      audio = new AudioContext();
      source = audio.createMediaElementSource(video);
      target = audio.createMediaStreamDestination();
      source.connect(target);
      stream.addTrack(target.stream.getAudioTracks()[0]);
      await audio.resume();
    }
    watchdog = setTimeout(fail, 15000);
    if (video.currentTime !== +start.value || video.seeking || video.readyState < 2) {
      await new Promise(resolve => { video.onseeked = resolve; video.currentTime = +start.value; });
    }
    if (failed) return;
    const mimeType = ['video/mp4','video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    if (!mimeType) return fail();
    recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond:5000000});
    const chunks = [];
    let bytes = 0;
    recorder.ondataavailable = e => {
      bytes += e.data.size;
      if (bytes > 200*1024*1024) return fail();
      chunks.push(e.data);
    };
    recorder.onerror = fail;
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      audio?.close();
      if (failed || !bytes) return fail();
      result = new Blob(chunks,{type:mimeType});
      if (bridge) send({type:mimeType});
      else send({file:result});
    };
    const stop = () => {
      cancelAnimationFrame(drawing);
      clearTimeout(watchdog);
      video.pause();
      if (recorder.state === 'recording') recorder.stop();
    };
    const draw = () => {
      if (failed || video.currentTime >= +end.value || video.ended) return stop();
      ctx.drawImage(video,(w-sw)/2,(h-sh)/2,sw,sh,0,0,canvas.width,canvas.height);
      $('status').textContent = Math.round(100*(video.currentTime-start.value)/(end.value-start.value))+'%';
      drawing = requestAnimationFrame(draw);
    };
    video.onended = stop;
    video.ontimeupdate = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(fail,15000);
      if (video.currentTime >= +end.value) stop();
    };
    document.onvisibilitychange = () => { if (document.hidden && recorder.state === 'recording') fail(); };
    // Wait for decoding to resume after seeking so startup time isn't recorded.
    await video.play();
    if (failed || video.ended || video.currentTime >= +end.value) return fail();
    recorder.start(1000);
    draw();
  } catch { fail(); }
};
if (bridge) send({next:true});
</script>`;
