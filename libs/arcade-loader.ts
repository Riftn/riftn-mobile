/**
 * The Riftn Games loading screen: a line of light crosses the logo and leaves it
 * lit behind it, as far as the game has come. When the game is there the screen
 * parts along that same line.
 *
 * A plain string and no DOM: the web draws it in a shadow root (curtain.ts), the
 * phone app in a small web view (same file, libs/arcade-loader.ts).
 * Only `transform` and `opacity` move, on HTML elements, so it keeps going while
 * a game holds up everything else.
 */
const LOGO = '<svg viewBox="0 0 657.9 293.1" fill="currentColor" fill-rule="evenodd"><path d="M42.5 211L55.5 211.1L59.1 210.6L62.6 208.7L65.4 205.2L66.3 201L66.4 155.2L66.8 149.3L67.7 147.6L69.2 145.7L72.5 143.7L75.7 143L82 142.9L117.8 143L121 143.3L125.9 145.1L129.7 148L133 151.7L165 197L169.1 201.8L172.1 204.7L177.1 207.8L185.2 210.7L194.5 211.1L205 211.1L206.7 210.7L206.5 209.3L171.1 159.4L155.3 136.5L156.2 135.2L163.4 130.8L171.5 124.7L177.4 119.3L183.7 112.3L190.6 102.7L194.6 95.8L196.6 91.3L197.6 87.7L198 84.4L197.5 82.8L196.5 82L194.1 81.5L179.8 81.5L176.3 82.1L173.4 83.2L171.1 84.7L168.9 86.8L159.4 100.2L156.2 103.6L151.7 107.6L146.1 111.5L141.8 113.6L136.9 115.7L130.8 117.5L126.8 118L121.5 118.1L59.8 118.2L53.5 119.6L50.2 121.3L47.5 123.2L45.1 125.6L43.2 128.6L41.8 131.5L40.8 136.2L40.5 203.5L40.6 209L41.1 210.5zM255.3 211.1L264.1 210.8L265.2 209.5L265.7 207.3L265.6 93.4L264.8 89.3L263.6 86.9L262.1 85.1L259.5 83.3L256.6 82.2L254.2 81.8L245.6 81.8L243.8 82.2L242.9 82.9L242.4 85.6L242.5 200.8L242.8 203.4L243.5 205.4L244.7 207.5L246.2 209L249.7 210.8zM301.8 211.1L309.7 211L310.9 210.5L311.6 209.4L311.8 157.5L312.6 156.5L313.4 156.2L315.7 156.1L379.8 156L381.4 155.4L381.9 154.2L382.1 145.2L381.6 141.3L380.6 139L379.3 137.5L377.4 136.2L375.9 135.7L371.7 135.1L313.3 135.2L312.3 134.8L311.8 133.5L311.9 119.9L313 115.2L315.2 111.4L317.7 108.5L320.3 106.3L324.2 104.2L327.9 103.1L384.1 102.8L386.3 102.6L389 101.8L391.1 100.6L393 98.9L393.9 97.8L394.8 95.4L395.2 91.4L395.1 84.1L394.8 82.9L394 82.1L392.5 81.5L390.4 81.4L353.4 81.4L330.2 81.5L324.4 82.1L317 84.2L309.3 88.3L301.9 94L296 100.7L291.8 108.4L290 113.9L289.3 118.6L289.3 201.1L290 204.8L291.3 207.4L292.5 208.8L294.2 209.9L296.2 210.7zM463.3 210.8L474.7 211L476.9 210.6L478 209.7L478.5 207.6L478.8 116.8L479.1 112.2L479.8 109.8L481.3 107.4L483.3 105.5L485.5 104.2L488.5 103.2L491.5 102.9L518.3 102.7L521.9 102L524.1 100.9L525.9 99.5L527.4 97.7L528.6 94.3L528.7 84.1L528.1 82.7L527.4 82L525.3 81.6L521.5 81.5L414.6 81.4L410.5 82L409 83.3L408.6 87.3L408.9 95.1L410 97.5L411.2 99L414.6 101.7L417.4 102.6L419.3 102.8L442.9 102.9L446.8 103.2L449.5 104.2L451.5 105.4L453.3 107.2L454.6 109.2L455.7 113.5L455.9 202.9L456.7 205.1L457.8 207.1L460.3 209.5zM645.9 211.1L655.9 210.9L656.7 210.5L657.5 209.7L657.8 207.9L657.9 94.9L657.6 89.9L656.7 87.3L655.7 85.6L654.1 84.1L652.4 83L649.8 82.1L646.8 81.7L636.5 81.8L635.1 82.4L634.4 83.6L634.1 87.5L634.1 169.7L634 172.9L633.4 173.6L632 172.5L603.7 132.2L580.6 99.9L574.5 91.8L571.2 88L568.8 86.1L565.7 84.2L559.6 82.2L554.5 81.6L549.9 81.5L546.4 81.7L544.4 82.3L543.5 83.6L543.1 87.4L543.1 199.7L543.6 204.2L545.1 207L547.7 209.5L550.9 210.9L563.6 211L565 210.6L565.8 209.6L566.2 201.4L566 120.4L566.2 119.4L567 119L567.7 119.5L573 127.5L612 182.8L626 201.9L630.1 205.8L635 208.9L640.5 210.7zM15.1 85.7L100.3 85.5L102.3 84.7L103 82.9L103.3 76.1L103.2 69.4L102.7 66.2L101.5 63.3L99.6 61.1L96.6 59L93 58.1L8.9 58L3 58.1L1.9 58.4L0.9 59L0.3 59.9L0 62.9L0.2 73.3L1.4 78.2L4.1 81.7L7.1 83.9L10.4 85.2zM179.1 61.4L194.3 61.5L196.6 60.9L197.9 59.4L198.1 57L196.8 52.4L193.8 44.9L188.1 35.2L181.5 26.2L173.6 18.4L165.4 12.1L154.6 6.1L147 3.2L139.2 1.1L130.1 0L47.6 0L46.2 0.5L45.5 1.6L45.1 3.5L45.1 12.6L45.9 18L47.1 20.6L48.3 22.3L50.8 24.6L52.9 25.8L58.1 26.9L130.2 27L136.6 28.2L142.3 30.1L146.9 32.2L151.8 35.3L155.6 38.4L160.1 42.8L162.5 45.6L170.1 57.2L173.3 59.7L175.9 60.8zM60.9 247.1L57.4 247.5L54.9 248.1L52.3 249.2L49.3 251.1L47.2 252.9L45.4 254.9L43.6 257.9L42.5 260.5L41.5 265.5L41.5 273.7L41.9 277.5L42.9 280.9L44.2 283.4L45.6 285.6L48.1 288.2L51.1 290.4L53.7 291.7L57.3 292.8L60.9 293.1L99.7 293.1L101.9 292.7L104 291.9L106 290.6L107.5 289.2L109.6 286L110.5 282.3L110.5 270.2L110.1 269.3L109.3 269L80.2 268.9L79.5 269.1L78.9 269.7L78.8 275.5L79.1 276.3L79.7 276.7L101.3 276.8L102.2 277.1L102.7 278L102.5 282.4L101.5 284.2L99.7 285.2L60.3 285.3L56.6 284.4L53.3 282.4L50.9 279.5L49.7 276.6L49.3 274.3L49.4 265.9L50 262.9L51.3 260.2L53.3 257.9L55.2 256.5L58 255.4L60.3 255L105.2 254.9L106.1 254.6L106.6 253.7L106.6 248.2L106.2 247.5L105.3 247.1zM185.5 281.5L185.9 280.5L186.9 280.1L237.7 280.1L238.4 280.5L238.8 281.3L238.8 291.7L239.1 292.5L240.1 293.1L245.7 293.1L246.4 292.5L246.7 291.7L246.7 266.7L246.3 263L245.6 260.3L243.4 255.9L240.1 252L235.8 249.2L231.1 247.5L227.1 247.1L197.1 247.1L193.6 247.5L190.8 248.2L186.5 250.3L183.3 253L180.2 257L178.3 261.5L177.7 266.7L177.7 291.7L178.3 292.9L179.1 293.1L184.2 293.1L185.2 292.5L185.5 291.7zM186.9 272.9L185.9 272.5L185.5 271.5L185.6 265.2L186.7 261.5L187.9 259.5L190.1 257.3L192.7 255.9L195.6 255L227 254.9L229.4 255.2L233 256.5L235.9 258.9L237.6 261.5L238.7 265.1L238.8 271.6L238.4 272.5L237.7 272.9zM321.7 265.9L322.2 262.9L323.6 260.1L326.2 257.4L328.9 255.8L331.1 255.2L333.4 254.9L348.1 254.9L349 255.2L349.5 256.3L349.5 292L349.9 292.7L350.6 293.1L356.2 293.1L357 292.6L357.3 291.7L357.4 255.7L357.9 255.2L358.7 254.9L374.1 255L377.2 255.6L379.9 256.9L382.2 258.9L383.9 261.4L384.9 264.3L385.1 266.8L385.2 292.3L385.7 292.9L386.5 293.1L391.7 293.1L392.4 292.8L392.8 292.3L392.9 266.6L392.2 261.5L390.4 257L388 253.7L384.3 250.5L379.8 248.2L377 247.5L373.5 247.1L332.2 247.2L327.2 248.1L322.4 250.5L319.5 252.9L317.1 255.9L315.3 259.3L314.2 263L313.8 266.6L313.8 291.7L314 292.5L314.8 293.1L320.4 293.1L321.1 292.8L321.6 292.1zM467.9 275.4L468.3 274.4L469.3 274L517.8 273.9L518.5 272.8L518.5 267.6L518.3 266.8L517.5 266.3L469.2 266.2L468.4 265.9L467.9 265.1L468 259.9L468.7 258.1L470 256.5L471.7 255.4L473.7 255L522.5 254.9L523.3 254.4L523.6 253.7L523.4 247.8L522.8 247.3L522.2 247.1L474.1 247.1L471.3 247.4L468.9 248.1L467 249.1L464.8 250.7L463.1 252.5L461.9 254.3L460.9 256.5L460.3 258.6L460.1 261.1L460.1 279.2L460.5 282.6L461.6 285.4L463.1 287.8L465.5 290.1L467.8 291.6L470.6 292.7L474 293.1L522.8 293L523.6 291.9L523.6 286.5L523.2 285.7L522.5 285.3L474.2 285.3L472.2 285L470 283.7L468.4 281.5L467.9 279.5zM604.2 247.1L599.9 247.8L596.1 249.8L593.4 252.5L591.4 256.3L590.7 260.6L591.4 264.8L593.1 268.2L596.1 271.3L599.7 273.3L603.4 274L645.5 274.1L647.6 275L649.3 276.8L650 279L649.9 281.2L649.1 282.8L647.9 284.1L646.6 284.9L644.9 285.3L591.8 285.3L591 285.8L590.7 286.5L590.7 291.9L591.2 292.8L592.1 293.1L645.4 293.1L648 292.6L650.5 291.7L653.2 289.9L655 288L656.6 285.5L657.6 282.5L657.9 279.7L657.6 276.9L656.6 273.8L655.1 271.4L652.8 269.1L650.3 267.6L647.8 266.6L644.6 266.2L603.4 266.1L601.3 265.4L599.7 264L598.8 262.4L598.6 260.2L599 258.4L600.2 256.6L601.7 255.5L603.8 255L656.8 254.9L657.5 254.5L657.9 253.7L657.9 248.4L657.4 247.4L656.5 247.1z"/></svg>';

/** The lean of the light, in degrees. */
const LEAN = 14;
/** How long it takes to open, in ms: the last of the logo lights up, then the screen parts. */
export const OPEN_MS = 820;

const f = (n: number) => +n.toFixed(2);

/**
 * `tau` is how long the game takes to load, in ms: 63% of the way there after
 * that long, never quite at the end. Put `data-open` on `.gl` to open it.
 */
export function drawLoader(title: string, tau: number, still = false): string {
  const LAST = 4, STOPS = 16;
  // From just left of the logo to just short of its end.
  const at = (stop: number) => f(8 + 86 * (1 - Math.exp(-LAST * stop / STOPS)));
  const keys = (name: string, frame: (x: number) => string) =>
    `@keyframes ${name}{${Array.from({ length: STOPS + 1 }, (_, i) => `${f(i / STOPS * 100)}%{transform:${frame(at(i))}}`).join('')}}`;
  const name = title.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  // How far the cut has moved sideways where it meets the top of the screen.
  const cut = f(50 * Math.tan(LEAN * Math.PI / 180));
  const lockup = `<div class="lk"><div class="lg">${LOGO}</div><p>${name}</p></div>`;
  return `<style>*{box-sizing:border-box;margin:0;padding:0}
.gl,.live,.half,.bg{position:absolute;inset:0;overflow:hidden}
.gl{color:#fff;font:600 15px/1.3 Manrope,system-ui,sans-serif;contain:strict;--w:min(64vw,72vh,460px);--t:${f(LAST * tau / 1000)}s}
.live{z-index:2}.bg{background:radial-gradient(75vmax 55vmax at 50% 46%,#17181c,#0a0a0c 55%,#050507)}
.lk{position:absolute;left:50%;top:50%;width:var(--w);transform:translate(-50%,-52%)}.lg{position:relative}.lg svg{display:block;width:100%}
.lk p{margin-top:calc(var(--w)*.1);text-align:center;color:#ffffffb8}
.off{color:#ffffff1f}.wipe{position:absolute;left:-20%;top:-10%;width:140%;height:120%;overflow:hidden;animation:wipe var(--t) linear both}
.back{position:absolute;inset:0;animation:back var(--t) linear both}.back svg{position:absolute;left:14.286%;top:8.333%;width:71.429%}
.ray{position:absolute;left:-20%;top:50%;width:140%;height:0;animation:ray var(--t) linear both}
.ray i{position:absolute;right:0;top:-70vh;height:140vh;width:2px;background:linear-gradient(#fff0 8%,#ffffff59 38%,#fff 50%,#ffffff59 62%,#fff0 92%);transform:skewX(-${LEAN}deg)}
.ray i+i{width:22vmin;background:linear-gradient(270deg,#ffffff30,#fff0);-webkit-mask:linear-gradient(#0000 14%,#000 50%,#0000 86%);mask:linear-gradient(#0000 14%,#000 50%,#0000 86%);transform-origin:100% 50%;animation:glow 2.4s ease-in-out infinite alternate}
${keys('wipe', (x) => `translateX(${f(x - 100)}%) skewX(-${LEAN}deg)`)}${keys('back', (x) => `skewX(${LEAN}deg) translateX(${f(100 - x)}%)`)}${keys('ray', (x) => `translateX(${f(x - 100)}%)`)}
@keyframes glow{from{opacity:.45}}.lk.in{animation:in .5s cubic-bezier(.2,.7,.2,1) both}@keyframes in{from{opacity:0}}
.full{position:absolute;inset:0;opacity:0;transition:opacity .22s ease-out}[data-open] .full{opacity:1}
[data-open] .ray{opacity:0;transition:opacity .22s}
[data-open] .live{visibility:hidden;transition:visibility 0s .26s}
.half{visibility:hidden}[data-open] .half{visibility:visible;animation:l .56s cubic-bezier(.7,0,.2,1) .26s both}[data-open] .half.r{animation-name:r}
.l{clip-path:polygon(-60vh -1px,calc(50% + ${cut}vh) -1px,calc(50% - ${cut}vh) calc(100% + 1px),-60vh calc(100% + 1px))}.r{clip-path:polygon(calc(50% + ${cut}vh) -1px,calc(100% + 60vh) -1px,calc(100% + 60vh) calc(100% + 1px),calc(50% - ${cut}vh) calc(100% + 1px))}
@keyframes l{to{transform:translateX(calc(-50% - ${cut}vh))}}@keyframes r{to{transform:translateX(calc(50% + ${cut}vh))}}
[data-still] .ray{display:none}.gl[data-still][data-open]{opacity:0;transition:opacity .3s}.gl[data-still] .half{display:none}</style>
<div class="gl" role="progressbar" aria-label="${name}"${still ? ' data-still' : ''}><div class="half l" aria-hidden="true"><div class="bg"></div>${lockup}</div><div class="half r" aria-hidden="true"><div class="bg"></div>${lockup}</div><div class="live" aria-hidden="true"><div class="bg"></div><div class="lk in"><div class="lg"><div class="off">${LOGO}</div><div class="wipe"><div class="back">${LOGO}</div></div><div class="ray"><i></i><i></i></div><div class="full">${LOGO}</div></div><p>${name}</p></div></div></div>`;
}

/** Games with a loading screen of their own: the colour of its first picture, until it is there. */
export const BACKDROPS: Record<string, string> = {
  smashed: 'radial-gradient(60vw 60vh at 50% 45%,#3a1a0a,#0d0c0c 75%)',
  'home-for-christmas': '#050a18',
  trenchstar: '#04060a',
  barca: '#141b2e',
  'street-slayer': '#000',
  'gods-eye': '#0a0a0f',
  hq: '#05070c',
};
