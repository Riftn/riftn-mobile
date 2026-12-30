const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

// Compiles the Glass pool light shader the way Skia does on phones and checks
// that it draws dark water with bright ripples, not a flat or blown-out fill.
async function main() {
  const source = fs.readFileSync(path.join(__dirname, '../components/theme/GlassPoolLight.tsx'), 'utf8');
  const shaderSource = source.match(/RuntimeEffect\.Make\(`([\s\S]*?)`\)/)?.[1];
  assert.ok(shaderSource, 'Missing Glass shader');
  const kit = await CanvasKitInit({
    wasmBinary: fs.readFileSync(require.resolve('canvaskit-wasm/bin/full/canvaskit.wasm')),
  });
  const errors = [];
  const effect = kit.RuntimeEffect.Make(shaderSource, error => errors.push(error));
  assert.ok(effect, errors.join('\n'));
  const W = 200, H = 430;
  const accent = [10 / 255, 222 / 255, 230 / 255];
  // size, time, zoom, gain, accent, top, bottom
  const shader = effect.makeShader([W, H, 6.6, 1.15, 1, ...accent, 4 / 255, 45 / 255, 55 / 255, 2 / 255, 24 / 255, 30 / 255]);
  assert.ok(shader, 'Could not bind Glass uniforms');
  const surface = kit.MakeSurface(W, H);
  assert.ok(surface, 'Could not create the pool light surface');
  const paint = new kit.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  surface.flush();
  const image = surface.makeImageSnapshot();
  const pixels = image.readPixels(0, 0, {
    width: W, height: H, colorType: kit.ColorType.RGBA_8888,
    alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB,
  });
  assert.ok(pixels, 'Could not read rendered Glass pixels');
  const greens = [];
  for (let i = 1; i < pixels.length; i += 4) greens.push(pixels[i]);
  greens.sort((a, b) => a - b);
  const at = (q) => greens[Math.floor(q * (greens.length - 1))];
  assert.ok(at(.5) < 90, `The water is too bright (median green ${at(.5)})`);
  assert.ok(at(.995) > 150, `The ripples are missing (top green ${at(.995)})`);
  image.delete(); paint.delete(); shader.delete(); effect.delete(); surface.delete();
  console.log(`Glass pool light compiled and rendered: median green ${at(.5)}, ripples up to ${at(.995)}.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
