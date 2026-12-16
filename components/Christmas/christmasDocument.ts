// Bundled artwork only. No page loads or external assets during startup.
const sceneScript = String.raw`
// Shared with the other Riftn client. The host handles skip, fade and dismissal.
function playChristmasScene(canvas, scene, greeting, rtl) {
  const ctx = canvas.getContext('2d', {
    alpha: false
  });
  if (!ctx) throw new Error('Canvas unavailable');
  // The everyday wordmark stays unchanged. Only the seasonal T extends above the crossbar.
  const wordmark = new Path2D(WORDMARK_PATH);
  const cross = new Path2D(CROSS_PATH);
  const {
    sin,
    cos,
    pow,
    sqrt,
    PI,
    min,
    max,
    exp,
    abs,
    floor
  } = Math, TAU = PI * 2;
  const clamp = (n, lo = 0, hi = 1) => max(lo, min(hi, n));
  const mix = (a, b, n) => a + (b - a) * n;

  function smooth(x) {
    x = clamp(x);
    return x * x * (3 - 2 * x)
  }
  const ramp = (t, a, b) => smooth((t - a) / (b - a));

  function rng(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296
    };
  }

  function stops(grad, colors) {
    colors.forEach((col, j) => Array.isArray(col) ? grad.addColorStop(...col) : grad.addColorStop(j / (colors
      .length - 1), col));
    return grad;
  }

  function shade(c, x, y, u, v, ...cols) {
    return stops(c.createLinearGradient(x, y, u, v), cols)
  }

  function blob(c, x, y, rx, ry, color, opacity = 1, soft = .32) {
    if (opacity < .001 || rx <= 0 || ry <= 0) return;
    c.save();
    c.globalAlpha *= clamp(opacity);
    c.translate(x, y);
    c.scale(rx, ry);
    c.fillStyle = stops(c.createRadialGradient(0, 0, 0, 0, 0, 1), [color, [soft, color + '72'], color + '00']);
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }

  function dot(c, x, y, r, col, a = 1) {
    if (a <= 0 || r <= 0) return;
    const g = c.globalAlpha;
    c.globalAlpha *= clamp(a);
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    c.globalAlpha = g;
  }

  function rect(c, x, y, w, h, col) {
    c.fillStyle = col;
    c.fillRect(x, y, w, h)
  }

  function poly(c, pts, col) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    c.fillStyle = col;
    c.fill();
  }

  function line(c, p, col, lw = 1, a = 1) {
    if (a <= 0) return;
    const g = c.globalAlpha;
    c.globalAlpha *= clamp(a);
    c.lineWidth = lw;
    c.strokeStyle = col;
    if (Array.isArray(p)) {
      c.beginPath();
      c.moveTo(...p[0]);
      for (let j = 1; j < p.length; j++) c.lineTo(...p[j]);
      c.stroke()
    } else c.stroke(typeof p === 'string' ? new Path2D(p) : p);
    c.globalAlpha = g;
  }

  function drawLogo(c, x, y, w, fill, a = 1) {
    if (a <= 0) return;
    c.save();
    c.translate(x - w * .5, y);
    c.scale(w / 720, w / 720);
    c.globalAlpha *= clamp(a);
    c.fillStyle = fill;
    c.fill(wordmark);
    c.fillStyle = shade(c, 457, 35, 487, 212, '#ffedb6', '#ffda83', '#fff0bd', '#ecae49');
    c.fill(cross);
    c.restore();
  }

  function sparkle(c, x, y, r, col, a, turn = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.globalAlpha *= clamp(a);
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(0, -r * 1.25);
    for (let j = 0; j < 4; j++) {
      c.quadraticCurveTo(.06 * r, -.09 * r, r * (j % 2 ? 1.25 : 1), 0);
      c.rotate(PI / 2);
    }
    c.fill();
    c.restore();
  }

  function grain(c, w, h, seed, n = .06) {
    const s = 192,
      t = document.createElement('canvas');
    t.width = t.height = s;
    const ctx = t.getContext('2d', { willReadFrequently: scene === 'midnight-flyby' }),
      im = ctx.createImageData(s, s),
      data = im.data;
    const r = rng(seed);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = data[i + 1] = data[i + 2] = r() > .5 ? 255 : 0;
      data[i + 3] = r() * 255;
    }
    ctx.putImageData(im, 0, 0);
    c.save();
    c.globalAlpha *= n;
    c.fillStyle = c.createPattern(t, 'repeat');
    c.fillRect(0, 0, w, h);
    c.restore();
  }

  // Rasterize the detailed Christmas Eve scenery once in software. Queuing
  // all the pine branches on the moving canvas can stall the entire flyby.
  function layer(w, h, k, fn) {
    const t = document.createElement('canvas');
    t.width = Math.round(w * k);
    t.height = Math.round(h * k);
    const c = t.getContext('2d', { willReadFrequently: scene === 'midnight-flyby' });
    c.scale(t.width / w, t.height / h);
    fn(c);
    return t;
  }

  function snow(c, w, h, t, count, seed, amount, colors) {
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      const z = pow(r(), 3),
        phase = r() * TAU;
      const x = r() * w + sin(t * 1.8 + phase) * z * 11 - t * 8 * z;
      const y = (r() * (h + 34) + t * (18 + z * 100)) % (h + 34) - 17;
      const bright = clamp(.22 + .4 * cos(phase + t * 1.45) + .52 * z, .09, .86) * amount;
      const col = colors[i % colors.length],
        rad = .45 + 2.1 * z;
      if (z > .87) blob(c, x, y, rad * 3.6, rad * 3.6, col, bright * .75, .46);
      else dot(c, x, y, rad, col, bright);
    }
  }

  function skyText(c, x, y, size, maxW, face, col, a = 1, tracking = 0) {
    if (a <= 0) return;
    c.save();
    c.globalAlpha *= clamp(a);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillStyle = col;
    c.font = face.replace('@', size + 'px');
    c.letterSpacing = rtl ? '0px' : tracking + 'px';
    c.direction = rtl ? 'rtl' : 'ltr';
    c.fillText(greeting, x, y, maxW);
    c.restore();
  }

  function spiral(w, h, k) {
    const x = w / 2,
      more = h - 600,
      top = 86 + .35 * more,
      base = top + 193 + .115 * more;
    const lw = min(305, w * .638),
      ly = base + 56 + more * .07,
      ty = ly + lw * .296 + 64 + more * .038,
      sun = '#ffad39';
    const back = layer(w, h, k, c => {
      const r = rng(692);
      rect(c, 0, 0, w, h, shade(c, 0, 0, 0, h, '#021310', '#031613', '#010906', '#000604'));
      blob(c, x, top + 118, 455, 400, '#0d523e', .6, .34);
      for (let i = 0; i < 36; i++) {
        const t = r() * TAU,
          px = x + cos(t) * (175 + r() * w * .58),
          py = h * .46 + sin(t) * (128 + r() * h * .41);
        blob(c, px, py, 40 + r() * 215, 46 + r() * 176, i % 2 ? '#000201' : '#265d46', .16);
      }
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < w * .13; i++) {
        const px = r() * w,
          py = r() * h,
          d = Math.hypot((px - x) * 1.05, (py - h * .47) * .8);
        if (d < min(275, w * .43)) continue;
        const radius = 3 + 29 * pow(r(), 2);
        const bright = .018 + r() * .083;
        const col = i % 4 === 0 ? '#57eab6' : sun;
        blob(c, px, py, radius * 1.35, radius * 1.35, col, bright, .72);
        dot(c, px, py, radius, col, bright * .5);
        blob(c, px, py, radius * 3.2, radius * 3.2, col, bright * .54);
      }
      for (let i = 0; i < w * .68; i++) {
        const px = r() * w,
          py = r() * h,
          radius = .16 + 1.3 * pow(r(), 4);
        dot(c, px, py, radius, '#ffebbb', .08 + r() * .56);
        if (radius > 1.15) blob(c, px, py, 6, 6, sun, .34);
      }
      c.globalCompositeOperation = 'source-over';
      grain(c, w, h, 150, .035);
    });
    // Travel from the open bowl of the R into a tapered helix. The final point becomes the star.
    function track(u, t, strand) {
      if (u < 0) {
        const f = 1 + u / .22,
          a = clamp(f),
          b = 1 - a;
        const sx = x - lw * .226,
          sy = ly + lw * .099;
        return [b * b * b * sx + 3 * b * b * a * (x + 12) + 3 * b * a * a * (x + 199) + a * a * a * (x + 149),
          b * b * b * sy + 3 * b * b * a * (ly + 21) + 3 * b * a * a * (base + 24) + a * a * a * base, .85
        ];
      }
      const spin = TAU * (u * 3.58 + .68 * u * u) + .30 * sin(u * PI) + .22 * sin(u * PI) * sin(t * 2.1);
      const rad = 149 * pow(1 - u, 1.13);
      const angle = spin + strand * .089 * sin(1.4 * spin + .8 * t);
      const spread = sin(u * PI) * (.48 + .52 * pow(cos(1.85 * spin), 2));
      return [x + cos(angle) * (rad + strand * spread * 6), mix(base, top, u) - sin(angle) * rad * .144 +
        strand * (3.7 + cos(spin * 1.6) * 3) * sin(PI * u),
        .56 - .44 * sin(angle)
      ];
    }
    const specks = [],
      r = rng(8307);
    for (let i = 0; i < 1080; i++) {
      const u = r(),
        j = r(),
        spread = (1.1 - u * .6) * (1.5 + 25 * j * j * j);
      specks.push([u, (r() - r()) * spread * 2.8, (r() - r()) * spread * 2.4, .2 + pow(r(), 3) * 1.58, r() *
        TAU]);
    }
    const fill = [];
    for (let i = 0; i < 640; i++) {
      const u = r(),
        a = r() * TAU;
      fill.push([x + sin(a) * (1 - u) * 114 * sqrt(r()), mix(base, top, u), .14 + 1.15 * r(), r() * TAU, u]);
    }
    return function paint(c, t) {
      c.drawImage(back, 0, 0, w, h);
      snow(c, w, h, t, w * .14, 311, .58, ['#f5fcfc', '#ffdaa0', '#b2ebdf']);
      const p = clamp((t - .08) / .98),
        f = 1 - pow(1 - p, 1.37),
        end = mix(-.22, 1, f),
        endFire = ramp(t, .96, 1.12);
      const fade = ramp(t, .08, .33),
        starPulse = exp(-pow((t - 1.075) * 12, 2));
      c.save();
      c.globalCompositeOperation = 'lighter';
      blob(c, x, base - 44, 210, 120, sun, .09 * fade);
      for (const [px, py, size, phase, u] of fill) {
        if (u > end) continue;
        const a = .44 + .34 * sin(phase + t * 5);
        dot(c, px + 1.7 * sin(t + phase), py + 4 * sin(.9 * t + phase), size, sun, a);
      }
      const paths = [];
      for (let q = -2; q <= 2; q++) {
        const stroke = new Path2D(),
          start = max(-.22, mix(-.22, .017, ramp(t, .46, 1.15)));
        const n = max(2, Math.ceil((end - start) * 510));
        for (let j = 0; j <= n; j++) {
          const u = mix(start, end, j / n);
          const [px, py] = track(u, t, q);
          if (!j) stroke.moveTo(px, py);
          else stroke.lineTo(px, py);
        }
        paths.push(stroke);
      }
      c.lineJoin = 'round';
      const main = paths[2];
      for (const [width, opacity] of [
          [30, .024],
          [17, .038],
          [8, .082],
          [4, .14],
          [2.4, .22]
        ]) {
        line(c, main, sun, width, opacity * fade);
      }
      paths.forEach((path, j) => line(c, path, j % 2 === 1 ? '#ffdc93' : sun, j === 2 ? 1.32 : .52, (j === 2 ?
        .87 : .51) * fade));
      for (const [u, dx, dy, radius, phase] of specks) {
        if (u > end) continue;
        const [px, py, z] = track(u, t, 0);
        const a = (.52 + .46 * cos(t * 5 + phase)) * (.55 + z * .56),
          vx = px + dx + sin(t * 2 + phase) * 1.6,
          vy = py + dy + cos(t + phase) * 1.5;
        dot(c, vx, vy, radius, phase < 3 ? sun : '#ffedb5', a);
        if (radius > 1.05) blob(c, vx, vy, radius * 4, radius * 4, sun, a * .46);
        if (radius > 1.52 && a > .7) sparkle(c, vx, vy, 3.6, '#ffedbb', a, phase);
      }
      const [hx, hy] = track(end, t, 0);
      blob(c, hx, hy, 43 + 54 * endFire, 43 + 43 * endFire, sun, .37);
      blob(c, hx, hy, 20, 20, sun, .77);
      blob(c, hx, hy, 10, 10, '#fff6c8', .92);
      dot(c, hx, hy, 2.7, '#fffdf3');
      const sr = 14 + 11 * endFire + 14 * starPulse;
      sparkle(c, hx, hy, sr, '#fff5ce', .94);
      sparkle(c, hx, hy, sr * .71, sun, .82, PI * .25);
      sparkle(c, hx, hy, sr * .30, '#fffce9', .92, PI * .25);
      blob(c, hx, hy, sr * 2.9, 1.3, sun, .69);
      blob(c, hx, hy, 1.3, sr * 1.9, sun, .74);
      c.restore();
      const lx = x - lw * .75 + lw * 1.65 * ramp(t, .15, 1.24);
      const white = shade(c, lx - lw * .7, 0, lx + lw * .7, 0, '#fffef9', '#ffffff', '#ffe3a2', '#ffffff',
        '#fbfff9');
      drawLogo(c, x, ly, lw, white, ramp(t, 0, .24));
      const alpha = ramp(t, .29, .58);
      c.save();
      c.font = '32px Georgia, "Times New Roman", serif';
      c.letterSpacing = rtl ? '0px' : '.54px';
      const dots = greeting.endsWith('...');
      const msg = dots ? greeting.slice(0, -3) : greeting;
      c.direction = rtl ? 'rtl' : 'ltr';
      c.textAlign = 'left';
      const len = c.measureText(msg).width,
        txtW = len + (dots ? 33 : 0);
      // Scale the entire line, including the lights, for long translations.
      const fit = min(1, w * .86 / max(1, txtW));
      c.translate(x, 0);
      c.scale(fit, 1);
      c.translate(-x, 0);
      const left = x - txtW * .5;
      c.globalAlpha = alpha;
      c.fillStyle = '#ffedc5';
      c.fillText(msg, left + (rtl && dots ? 33 : 0), ty + (1 - alpha) * 7);
      for (let i = 0; dots && i < 3; i++) {
        const tt = .61 + i * .192,
          xx = rtl ? left + 27 - i * 10.3 : left + len + 6 + i * 10.3,
          yy = ty - 2.6;
        const born = ramp(t, tt, tt + .095),
          light = exp(-pow((t - tt - .088) * 16, 2));
        blob(c, xx, yy, 9 + light * 10, 9 + light * 10, sun, (.59 + .36 * light) * born);
        dot(c, xx, yy, 2.14 + .93 * light, '#fff0b2', born);
        if (light > .033) sparkle(c, xx, yy, 8 * light, '#fffdfa', light);
      }
      c.restore();
    };
  }

  function pine(c, x, y, height, col, seed, light) {
    const r = rng(seed),
      wid = height * (.131 + .082 * r()),
      lean = (r() - .5) * .036 * height;
    c.save();
    c.translate(x, y);
    c.scale(wid / 25, height / 100);
    rect(c, -1.25, -75, 2.5, 75, col);
    const branches = [];
    for (let s of [-1, 1]) {
      const p = [];
      for (let j = 0; j < 13; j++) {
        let u = (j + 1) / 13,
          y0 = -100 + 85 * u,
          dist = 25 * pow(u, .91) * (.73 + .41 * r());
        const xp = lean * (1 - u);
        if (!j) p.push([xp, -101]);
        const b = [
          [xp + s * dist * .42, y0 - 11],
          [xp + s * dist * .54, y0 - 6],
          [xp + s * dist * .82, y0 - 5.6],
          [xp + s * dist * .72, y0 - 4.5],
          [xp + s * dist, y0 - .2 + r() * 3],
          [xp + s * dist * .79, y0],
          [xp + s * dist * .68, y0 + 1.5],
          [xp + s * dist * .42, y0 - .4]
        ];
        p.push(...b);
        if (light && s === light[0] && r() > .23) branches.push([b[0], b[1], b[2], b[3], b[4],
          [b[1][0], y0 - 2]
        ]);
      }
      p.push([.1, -7], [lean, -101]);
      poly(c, p, col);
    }
    if (light)
      for (let b of branches) poly(c, b, light[1]);
    c.restore();
  }

  function cabin(c, x, y, size, face, roof, lit, church, flip) {
    c.save();
    c.translate(x, y);
    c.scale(flip ? -size : size, size);
    const Y = church ? -44 : -25;
    const ice = '#a0c6e7',
      bright = '#fff1bd';
    blob(c, -5, 0, 84, 22, lit, .14);
    poly(c, [
      [-26, 0],
      [22, 1],
      [48, 10],
      [-60, 6]
    ], '#0d244d83');
    rect(c, -22, Y, 30, -Y, face);
    rect(c, 8, Y, 22, -Y, '#11234a');
    poly(c, [
      [-23, Y + 1],
      [-7, Y - 16],
      [9, Y + 1]
    ], face);
    const chimney = church ? 0 : 16;
    if (!church) {
      rect(c, chimney, Y - 20, 5, 13, face);
      rect(c, chimney - 1, Y - 21, 7, 2, '#a9cdeb')
    }
    poly(c, [
      [-7, Y - 17],
      [20, Y - 17],
      [35, Y + 1],
      [7, Y + 1]
    ], roof);
    poly(c, [
      [-28, Y + 2],
      [-7, Y - 20],
      [20, Y - 20],
      [35, Y - 1],
      [7, Y - 1],
      [-7, Y - 15],
      [-24, Y + 3]
    ], ice);
    line(c, [
      [-26, Y + 2],
      [-7, Y - 18],
      [9, Y + 1]
    ], '#ebf2fd', 2);
    if (church) {
      rect(c, -14, Y - 31, 14, 25, face);
      poly(c, [
        [-16, Y - 29],
        [-7, Y - 61],
        [2, Y - 29]
      ], face);
      line(c, [
        [-16, Y - 29],
        [-7, Y - 61]
      ], ice, 1.5);
      line(c, [
        [-7, Y - 60],
        [-7, Y - 69]
      ], '#1a3154', 1.7);
      dot(c, -7, Y - 68, 1.8, lit);
      dot(c, -7, Y - 22, 3.2, lit);
      blob(c, -7, Y - 22, 12, 12, lit, .6);
    }
    const wins = church ? [
      [-14, -20, 4, 14],
      [-4, -20, 4, 14],
      [16, -21, 5, 16],
      [24, -21, 4, 16]
    ] : [
      [-17, -17, 5.5, 8],
      [-3, -17, 5.5, 8],
      [13, -17, 4, 7],
      [22, -17, 4, 7],
      [-9, -30, 4, 5]
    ];
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const [u, v, ww, hh] of wins) {
      blob(c, u + ww * .5, v + hh * .5, ww * 3, hh * 2, lit, .64);
      rect(c, u, v, ww, hh, lit);
      rect(c, u + .9, v + .6, ww * .54, hh * .87, bright);
    }
    c.restore();
    for (const [u, v, ww, hh] of wins) {
      rect(c, u + ww / 2, v, .64, hh, '#40182a');
      rect(c, u, v + hh * .4, ww, .54, '#40182a');
    }
    c.restore();
  }
  // Paint the village and moon once per viewport, independently of the flight path.
  function village(w, h, k) {
    const light = '#ffb14b';
    return layer(w, h, k, c => {
      const r = rng(1354);
      const ridge = (x, idx) => {
        const d = abs(2 * x / w - 1),
          amp = idx === 0 ? .33 : .21;
        return h * (.76 + idx * .046) - pow(d, 1.17) * h * amp + max(0, 1 - d) * h * (idx === 0 ? .061 :
            .035) +
          sin(x * .017 + idx) * 23 + sin(x * .033 + idx) * 8 + cos(x * .057 - .3) * 4 + cos(x * .18) * 2;
      };
      for (let i = 0; i < 2; i++) {
        const crags = [];
        for (let u = -5; u < w + 7; u += 3) crags.push([u, ridge(u, i) + r() * 4]);
        const path = [...crags, [w + 8, h],
          [-6, h]
        ];
        poly(c, path, shade(c, 0, h * .48, 0, h * .88, ...(i === 0 ? ['#204273', '#4674a7', '#80b0cc'] : [
          '#0d2b54', '#1f4672', '#6097c6'
        ])));
        c.save();
        c.clip();
        for (let j = 0; j < crags.length - 3; j += 3) {
          const [u, v] = crags[j], s = u > w / 2 ? 1 : -1, d = 9 + r() * 52, run = d * (.77 + .35 * cos(
            .24 * u));
          poly(c, [
            [u, v - 4],
            [u + 15, v - 4],
            [u + s * run * .5, v + 11],
            [u + s * run * .86, v + 17],
            [u + s * run * .5, v + 13],
            [u + s * run * 1.12, v + d * .92]
          ], i === 0 ? '#bed7ee20' : '#648db62c');
        }
        c.restore();
        if (i)
          for (let u = -5; u < w; u += 1.8) pine(c, u, ridge(u, i) + 6, 4 + r() * 18, '#244873', floor(r() *
            999));
      }
      for (let j = 0; j < 3; j++) {
        const y = u => h * (.806 + j * .024) + sin(.012 * u + j * .7) * 21 - h * .065 * pow(abs(2 * u / w -
          1), 1.6);
        const pts = [];
        for (let u = -10; u < w + 12; u += 5) pts.push([u, y(u)]);
        const color = ['#18365b', '#0f2a50', '#0b1f40'][j];
        poly(c, [...pts, [w + 10, h],
          [-9, h]
        ], color);
        for (let u = -8; u < w + 10; u += 3) pine(c, u, y(u) + 8, 10 + r() * (20 + 13 * j), color, floor(
        r() * 65642));
        if (j === 0) {
          for (let i = 0; i < 58; i++) {
            const u = w * r(),
              v = y(u) + r() * 25;
            dot(c, u, v, 1.25, light, r());
            blob(c, u, v, 6, 5, light, .52);
          }
        }
      }
      const land = (u, n) => h * (.851 + n * .086) + sin(u * .012 + .4 + n * 3.4) * 16 + sin(u * .005 + n) *
        11;
      for (let n = 0; n < 2; n++) {
        const edge = [];
        for (let u = -9; u < w + 12; u += 4) edge.push([u, land(u, n)]);
        const snow = n ? ['#769dc2', '#254579', '#142f53'] : ['#abd1ee', '#547fac', '#2d5180'];
        poly(c, [...edge, [w + 7, h],
          [-9, h]
        ], shade(c, 0, h * (.81 + .1 * n), 0, h * (.935 + .1 * n), ...snow));
        line(c, edge, '#cce3f46b', 2);
        for (let j = 0; j < 190; j++) {
          const x = r() * w,
            y = land(x, n) + r() * 77;
          line(c, [
            [x, y],
            [x + 4 + r() * 25, y + sin(x * .03) * 2]
          ], j % 2 ? '#d8edff31' : '#27497927', r() * 1.8 + .3);
        }
        const rows = n === 0 ? [
          [.11, .58],
          [.19, .93],
          [.275, .67],
          [.35, .46],
          [.485, .51],
          [.553, .63],
          [.663, .71, 1],
          [.726, .61],
          [.789, .86],
          [.89, .67]
        ] : [
          [.11, .85],
          [.236, 1.17],
          [.357, .77],
          [.819, 1.06]
        ];
        const adapt = min(1, w / 710);
        for (let j = 0; j < rows.length; j++) {
          const [f, size, isChurch] = rows[j], xx = w * f, yy = land(xx, n) + 4;
          if (isChurch) blob(c, xx, yy - 27, 72, 60, light, .20);
          cabin(c, xx, yy, size * adapt, '#101f40', '#394f70', light, isChurch, j % 2 === 0);
        }
        for (let j = 0; j < 35; j++) {
          const xx = r() * w;
          if (rows.find(row => abs(row[0] * w - xx) < 25 * row[1] * adapt)) continue;
          pine(c, xx, land(xx, n) + r() * 10, (22 + 58 * r()) * adapt, n ? '#081834' : '#0e2441', 328 + j, [
            xx < w / 2 ? 1 : -1, '#6c96ca'
          ]);
        }
      }
      for (let s of [1, -1]) {
        for (let j = 0; j < 17; j++) {
          const portion = r() * .178,
            xx = s === 1 ? portion * w : w * (1 - portion);
          pine(c, xx, h + 14 + (j % 4) * 8, (.28 - portion * .96) * h * (.42 + r() * .9), '#040f26', j *
            17 + 256, [s, '#274773']);
        }
        const xx = s === 1 ? w * .02 : w * .98;
        pine(c, xx, h + 31, h * (s === 1 ? .63 : .54), '#020b1f', 2390 + s, [s, '#203f68']);
        pine(c, xx + s * w * .068, h + 38, h * (s === 1 ? .4 : .44), '#05132d', 23891 + s, [s, '#345989']);
      }
      rect(c, 0, h * .91, w, h * .09, shade(c, 0, h * .91, 0, h, '#01102700', '#02102a90'));
    });
  }

  function nightSky(w, h, k, x, y, radius) {
    return layer(w, h, k, c => {
      const r = rng(21389);
      rect(c, 0, 0, w, h, shade(c, 0, 0, 0, h, '#020c24', [.34, '#0b2c61'], [.64, '#254f81'], [.81,
        '#a7cde4'
      ], '#4c82b1'));
      blob(c, x, y, radius * 3.7, radius * 3.7, '#60a7d9', .73);
      for (let j = 0; j < 690; j++) {
        const px = r() * w,
          py = r() * h * .77,
          size = .25 + 1.08 * pow(r(), 3);
        dot(c, px, py, size, '#e9faff', .15 + .72 * r());
        if (j % 18 === 0) {
          blob(c, px, py, 10, 10, '#9fcfff', .48);
          sparkle(c, px, py, r() * 3 + 2, '#e9f7ff', .76);
        }
      }
      for (let j = 0; j < 16; j++) {
        const u = w * r(),
          v = h * (r() * .63 + .04);
        for (let i = 0; i < 19; i++) {
          const px = u + (r() - .5) * 230,
            py = v + sin(.026 * px) * 8 + r() * 24;
          blob(c, px, py, 40 + r() * 124, 4 + r() * 18, '#64a9da', .043);
        }
      }
      blob(c, x, y, radius * 1.95, radius * 1.95, '#d6f6ff', .83, .42);
      blob(c, x, y, radius * 1.24, radius * 1.24, '#f5feff', .9, .7);
      c.save();
      c.beginPath();
      c.arc(x, y, radius, 0, TAU);
      c.clip();
      const l = radius;
      rect(c, x - l, y - l, l * 2, l * 2, shade(c, x - l * .6, y - l, x + l * .55, y + l, '#e5f9ff',
        '#fffbee', '#daebf4'));
      for (let j = 0; j < 88; j++) {
        const xx = x + (r() - .5) * l * 2,
          yy = y + (r() - .5) * l * 2,
          d = r() * l * .22 + 1;
        if (sin(xx * .08) + cos(yy * .09) < -.3) continue;
        for (let g = 0; g < 13; g++) {
          const a = r() * TAU,
            v = r() * d,
            cr = (.1 + r()) * d;
          blob(c, xx + cos(a) * v, yy + sin(a) * v, cr, cr, '#6592b8', .036, .67);
        }
      }
      for (let i = 0; i < 610; i++) {
        const xx = x + (r() - .5) * l * 2,
          yy = y + (r() - .5) * l * 2,
          b = r() * l * .052;
        dot(c, xx, yy, b, '#749fb7', .063);
        dot(c, xx + .6, yy - .65, b * .89, '#fffdf1', .29);
      }
      c.restore();
      c.beginPath();
      c.arc(x, y, radius - 1, 0, TAU);
      c.lineWidth = 1.55;
      c.strokeStyle = '#f4fcff';
      c.stroke();
      for (let j = 0; j < 4; j++) {
        const u = x + (j % 2 ? 1 : -1) * radius * (1.1 + r() * .5),
          v = y + radius * (.67 + j * .11);
        for (let i = 0; i < 9; i++) {
          const px = u + (r() - .5) * 130,
            py = v + sin(.029 * px) * 3 + r() * 8;
          blob(c, px, py, 34 + r() * 98, 2 + r() * 8, '#b9e3fa', .17);
        }
      }
      blob(c, x, y + radius + 86, min(350, w * .58), 124, '#001337', .8, .53);
      grain(c, w, h, 478, .045);
    });
  }
  const deerShape = new Path2D(
    'M-14 -2 Q-17 -5 -19 -9 Q-15 -9 -12 -6 Q-6 -7 1 -5 Q6 -4 10 -10 L14 -17 L10 -20 Q13 -21 16 -19 Q21 -19 22 -16 L27 -15 Q27 -11 20 -12 L17 -12 Q16 0 10 3 Q7 6 3 4 Q-3 2 -9 5 Q-16 4 -14 -2Z'
    );
  const sleighShape = new Path2D(
    'M-39 -22 Q-43 -25 -36 -25 Q-29 -25 -25 -14 Q-19 -6 6 -7 Q19 -7 23 -15 Q26 -21 32 -18 Q27 -18 27 -12 Q27 3 13 5 L-19 5 Q-32 5 -35 -11 Q-37 -19 -39 -22Z M-31 -10 C-42 -32 -24 -45 -13 -33 Q-14 -42 -7 -42 L-7 -38 L-3 -40 L-4 -34 C1 -24 -3 -20 -5 -10Z M-9 -7 Q-10 -23 2 -29 Q-1 -37 3 -40 Q-3 -44 -10 -36 Q-7 -49 5 -46 Q14 -44 14 -37 L17 -34 L15 -33 Q19 -30 16 -27 L17 -24 L13 -25 L18 -21 L25 -25 L27 -21 L19 -15 L12 -16 L17 -6Z'
    );

  function deer(c, x, y, phase, lead) {
    const ink = '#03112b';
    c.save();
    c.translate(x, y + sin(phase) * 2.5);
    c.rotate(-.08 + .06 * sin(phase));
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.fillStyle = ink;
    c.fill(deerShape);
    line(c,
      'M16 -18 C17 -24 7 -21 6 -31 M13 -21 Q5 -21 2 -27 M9 -24 L10 -29 M16 -22 L15 -27 M18 -19 Q23 -26 17 -30 M20 -23 L24 -26',
      ink, 1.46);
    for (let f of [-1, 1]) {
      for (let q of [-1, 1]) {
        const a = phase + (q < 0 ? 1.52 : 0) + (f < 0 ? .85 : 0);
        const tx = f === 1 ? 7 : -10,
          bx = tx + f * (5 + 6 * sin(a)),
          by = 6 + cos(a) * 3;
        const footX = bx + f * (3 + 7 * sin(a)) + (f === 1 ? -5 : -1),
          footY = by + 7 + 4 * cos(a + .75);
        line(c, [
          [tx, 1],
          [bx, by]
        ], ink, 3.8);
        line(c, [
          [bx, by],
          [footX, footY],
          [footX + f * 2, footY + .6]
        ], ink, 1.93);
      }
    }
    line(c, [
      [9, -6],
      [15, -2]
    ], '#bd7731', 1.65);
    dot(c, 14, -1, 1.05, '#ffeeb8');
    if (lead) {
      blob(c, 27, -15, 13, 13, '#ff3514', .97);
      dot(c, 27, -15, 2.26, '#ed2d18');
      dot(c, 27.4, -15.2, 1, '#ffe1bf')
    }
    c.restore();
  }

  function flyby(w, h, k) {
    const x = w * .5,
      extra = h - 600,
      y = 139 + extra * .30,
      mr = 86 + extra * .067;
    const bg = nightSky(w, h, k, x, y, mr),
      fg = village(w, h, k);
    const lw = min(266, w * .578),
      ly = y + mr + 36 + extra * .05;
    const scale = min(1.12, w / 432);
    const pos = t => mix(-176, w + 178, clamp((t - .09) / 1.71));
    const alt = u => y + 4 - 52 * sin((u - x) * 2.95 / w) - .043 * (u - x);
    return function paint(c, t) {
      c.drawImage(bg, 0, 0, w, h);
      const px = pos(t),
        py = alt(px),
        angle = Math.atan2(alt(px + 4) - alt(px - 4), 8);
      const r = rng(5248);
      c.save();
      c.globalCompositeOperation = 'lighter';
      for (let j = 0; j < 328; j++) {
        const distance = r() * 256,
          a = 1 - distance / 256;
        const sx = px - 113 * scale - distance,
          sy = alt(sx) + 4 * scale + (r() - .5) * (8 + distance * .21) + sin(j + t * 4) * 4;
        const light = a * a * (.73 + .27 * cos(j + t * 8)),
          sz = .4 + r() * 1.54;
        if (sx < -10 || sx > w + 10) continue;
        dot(c, sx, sy, sz, '#ffce76', light);
        if (j % 3 === 0) blob(c, sx, sy, 6, 6, '#ff984a', light * .57);
        if (j % 19 === 0) sparkle(c, sx, sy, 6, '#fff5ca', light);
      }
      c.restore();
      c.save();
      c.translate(px, py);
      c.rotate(angle);
      c.scale(scale, scale);
      const ink = '#030f25';
      for (let j = 0; j < 3; j++) {
        const dx = -66 + j * 60,
          dy = -7 + cos(j * 1.4 + t * 8) * 2;
        c.beginPath();
        c.moveTo(dx, dy);
        c.quadraticCurveTo(dx + 29, dy + 16, dx + 57, dy + 2);
        c.strokeStyle = ink;
        c.lineWidth = 1.08;
        c.stroke();
        deer(c, dx + 44, dy + 4, t * 10 + j * 1.92, j === 2);
      }
      c.translate(-92, 1);
      c.fillStyle = ink;
      c.fill(sleighShape);
      rect(c, -22, -12, 22, 8, ink);
      line(c, 'M-38 11 L22 11 Q40 10 37 -1 Q35 -5 31 -1 M-26 3 L-23 11 M13 3 L11 11 M-19 10 L-16 3', ink,
      2.7);
      dot(c, -10, -36, 3.8, ink);
      line(c, 'M25 -23 Q55 2 82 -4', ink, 1.17);
      line(c, 'M-33 -11 Q-21 6 17 0', '#ffb14b', 1.23);
      c.restore();
      c.drawImage(fg, 0, 0, w, h);
      snow(c, w, h, t, w * .34, 808, .78, ['#e2f7ff', '#fffaf3', '#c1eaff']);
      const show = ramp(t, .12, .46),
        phrase = ramp(t, .32, .61);
      drawLogo(c, x, ly + 6 * (1 - show), lw, '#f8fdff', show);
      skyText(c, x, ly + lw * .296 + 52 + extra * .02 + 6 * (1 - phrase), 28.8, min(382, w * .81),
        '500 @ "Segoe UI", Helvetica, Arial, sans-serif', '#ffffff', phrase, .85);
    };
  }

  const makeScene = scene === 'midnight-flyby' ? flyby : spiral;
  const playbackRate = 0.65;
  let width, height, paint, start, request, last = -Infinity;

  function frame(now) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w && h && (width !== w || height !== h)) {
      width = w;
      height = h;
      // Limit the three full-screen backing stores on high-density displays.
      const dpr = min(window.devicePixelRatio || 1, 2, sqrt(1400000 / (w * h)));
      const unit = min(h, w * 1.35) / 600;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(canvas.width * unit / w, 0, 0, canvas.height * unit / h, 0, 0);
      paint = makeScene(w / unit, h / unit, unit * dpr);
    }
    if (start === undefined) start = now;
    const elapsed = now - start;
    // Time-based motion never adds to the intro on slower devices.
    if (paint && now - last >= 1000 / 30 - 1) {
      last = now;
      ctx.save();
      paint(ctx, elapsed * playbackRate / 1000);
      ctx.restore();
    }
    // Keep snow and lights moving until the host finishes fading out.
    request = requestAnimationFrame(frame);
  }
  frame(performance.now());
  return () => cancelAnimationFrame(request);
}

// Letter outlines from riftn-wordmark-white.svg, with a Christmas-only cross.
const WORDMARK_PATH = [
  'M45.062,212.122C43.66,212.082 43.42,212.06 43.062,211.939C42.528,211.759 42.294,211.572 42.1,211.172C41.667,210.277',
  '41.646,209.769 41.664,200.625C41.671,196.861 41.694,182.334 41.713,168.344C41.733,154.353 41.777,141.753',
  '41.81,140.344C41.905,136.368 42.005,135.719 43.001,132.594C43.205,131.951 44.215,129.815 44.594,129.222C44.712,129.038',
  '44.88,128.737 44.967,128.551C45.055,128.366 45.243,128.074 45.384,127.904C45.525,127.733 45.732,127.451 45.843,127.277C46.546,126.18',
  '48.953,123.909 50.334,123.039C50.546,122.906 50.902,122.662 51.127,122.497C51.351,122.331 51.811,122.068',
  '52.149,121.911C52.486,121.755 52.902,121.524 53.073,121.399C53.359,121.189 54.783,120.559 55.75,120.215C56.199,120.055',
  '56.422,120.01 59.719,119.405C60.845,119.198 61.798,119.172 67.312,119.192C72.449,119.21 93.877,119.221 115.438,119.217C125.09,119.215',
  '126.498,119.189 129.344,118.965C130.913,118.841 131.572,118.727 132.438,118.429C132.833,118.293 133.522,118.1',
  '133.969,117.999C135.035,117.758 135.173,117.717 135.881,117.432C136.211,117.299 136.848,117.092 137.296,116.973C137.745,116.854',
  '138.365,116.642 138.675,116.502C138.986,116.362 139.62,116.124 140.085,115.973C140.565,115.816 141.118,115.586',
  '141.366,115.439C141.605,115.297 142.087,115.071 142.437,114.938C142.788,114.804 143.261,114.583 143.49,114.447C143.719,114.31',
  '144.185,114.081 144.526,113.937C144.867,113.793 145.261,113.603 145.401,113.514C145.541,113.426 145.95,113.215',
  '146.31,113.047C146.669,112.878 147.176,112.592 147.435,112.412C147.694,112.231 148.063,111.995 148.255,111.887C148.447,111.778',
  '148.729,111.582 148.88,111.449C149.032,111.317 149.339,111.102 149.562,110.972C149.786,110.842 150.137,110.602',
  '150.344,110.439C150.55,110.275 150.875,110.042 151.067,109.92C151.258,109.798 151.564,109.571 151.746,109.416C151.928,109.26',
  '152.26,109.026 152.485,108.895C152.709,108.764 152.933,108.595 152.982,108.52C153.031,108.445 153.231,108.264',
  '153.426,108.118C154.603,107.239 157.894,104.226 159.117,102.908C159.86,102.107 160.672,101.166 161.06,100.656C161.243,100.416',
  '161.469,100.134 161.563,100.031C161.656,99.928 161.846,99.675 161.985,99.469C162.123,99.263 162.328,99.009',
  '162.439,98.906C162.55,98.803 162.767,98.522 162.922,98.281C163.076,98.041 163.298,97.727 163.413,97.584C163.529,97.441',
  '163.768,97.089 163.944,96.802C164.12,96.516 164.357,96.183 164.471,96.062C164.584,95.942 164.776,95.672 164.898,95.463C165.02,95.254',
  '165.243,94.944 165.394,94.775C165.545,94.607 165.83,94.217 166.028,93.91C166.226,93.603 166.493,93.223 166.621,93.066C166.75,92.91',
  '166.948,92.612 167.061,92.406C167.174,92.2 167.343,91.933 167.436,91.812C167.529,91.692 167.741,91.341 167.906,91.031C168.071,90.722',
  '168.312,90.328 168.441,90.156C168.57,89.984 168.765,89.689 168.875,89.5C168.985,89.311 169.351,88.791 169.687,88.344C170.442,87.344',
  '171.587,86.264 173.023,85.199C173.131,85.119 173.352,84.985 173.514,84.902C173.677,84.818 174.021,84.611',
  '174.28,84.442C174.572,84.252 174.982,84.059 175.36,83.935C175.695,83.824 176.264,83.614 176.625,83.468C177.482,83.12',
  '178.059,82.982 179.688,82.74L181.031,82.54 187.812,82.531C191.542,82.527 194.925,82.546 195.329,82.574C196.133,82.629',
  '197.16,82.82 197.666,83.009C198.001,83.134 198.562,83.634 198.849,84.062C199.454,84.967 199.3,87.417 198.469,90.094C198.319,90.575',
  '198.095,91.32 197.97,91.75C197.845,92.18 197.656,92.685 197.551,92.872C197.446,93.06 197.221,93.562 197.053,93.987C196.884,94.413',
  '196.667,94.92 196.57,95.115C196.473,95.31 196.259,95.805 196.094,96.217C195.928,96.628 195.709,97.106 195.607,97.279C195.504,97.452',
  '195.296,97.861 195.144,98.188C194.993,98.514 194.747,98.936 194.599,99.125C194.451,99.314 194.21,99.708 194.064,100C193.918,100.292',
  '193.694,100.686 193.567,100.875C193.439,101.064 193.212,101.43 193.062,101.688C192.913,101.945 192.702,102.283',
  '192.594,102.438C192.487,102.592 192.241,102.988 192.048,103.316C191.855,103.645 191.652,103.952 191.597,103.998C191.442,104.126',
  '190.342,105.758 190.031,106.32C189.878,106.596 189.673,106.925 189.574,107.051C189.475,107.178 189.289,107.45',
  '189.16,107.656C189.03,107.862 188.819,108.144 188.691,108.281C188.562,108.419 188.375,108.644 188.276,108.781C188.177,108.919',
  '187.896,109.284 187.652,109.594C187.407,109.903 187.101,110.325 186.972,110.531C186.843,110.737 186.645,111.005',
  '186.532,111.125C186.419,111.245 186.25,111.47 186.155,111.625C186.06,111.78 185.865,112.047 185.722,112.219C185.578,112.391',
  '185.297,112.756 185.098,113.031C184.898,113.306 184.616,113.658 184.472,113.812C184.327,113.967 184.061,114.284',
  '183.88,114.516C183.7,114.748 183.526,114.938 183.495,114.938C183.464,114.938 183.287,115.141 183.101,115.391C182.915,115.64',
  '182.388,116.227 181.929,116.695C180.999,117.643 180.376,118.331 180.094,118.721C179.533,119.495 175.364,123.511',
  '174.397,124.207C174.22,124.334 174.06,124.478 174.042,124.526C174.024,124.574 173.786,124.782 173.515,124.989C173.243,125.195',
  '172.974,125.436 172.917,125.523C172.86,125.611 172.637,125.802 172.422,125.947C172.207,126.093 171.82,126.384',
  '171.562,126.594C171.305,126.805 170.995,127.045 170.875,127.128C170.755,127.211 170.497,127.426 170.301,127.605C170.106,127.784',
  '169.825,128.006 169.676,128.099C169.528,128.191 169.25,128.414 169.059,128.595C168.868,128.775 168.571,128.994',
  '168.399,129.082C168.227,129.169 167.961,129.345 167.809,129.473C167.656,129.601 167.292,129.86 167,130.049C166.708,130.238',
  '166.33,130.517 166.16,130.67C165.989,130.823 165.738,131.005 165.602,131.074C165.465,131.144 165.21,131.336',
  '165.036,131.5C164.861,131.665 164.536,131.905 164.312,132.034C164.089,132.163 163.723,132.402 163.5,132.565C163.277,132.728',
  '162.897,132.969 162.656,133.099C162.416,133.229 162.106,133.424 161.969,133.532C161.831,133.639 161.508,133.849',
  '161.25,133.998C160.992,134.148 160.605,134.409 160.39,134.579C160.174,134.748 159.768,134.984 159.488,135.103C159.207,135.221',
  '158.793,135.44 158.567,135.589C158.341,135.738 157.956,135.961 157.71,136.084C157.059,136.41 156.437,137.178',
  '156.529,137.544C156.565,137.689 156.808,138.085 157.297,138.798C157.408,138.961 157.701,139.389 157.947,139.75C158.194,140.111',
  '158.513,140.561 158.658,140.75C158.802,140.939 159.007,141.248 159.113,141.438C159.22,141.627 159.408,141.894',
  '159.532,142.031C159.656,142.169 159.891,142.479 160.054,142.72C160.217,142.962 160.464,143.314 160.602,143.502C160.74,143.69',
  '160.96,144.027 161.09,144.25C161.22,144.473 161.458,144.825 161.619,145.031C161.779,145.238 162.016,145.569',
  '162.145,145.768C162.274,145.966 162.473,146.234 162.588,146.361C162.703,146.489 162.959,146.847 163.157,147.156C163.356,147.466',
  '163.598,147.811 163.696,147.924C163.794,148.036 163.93,148.237 163.998,148.371C164.066,148.504 164.258,148.791',
  '164.425,149.009C164.592,149.228 164.864,149.64 165.029,149.926C165.193,150.212 165.453,150.591 165.607,150.77C165.76,150.948',
  '165.997,151.285 166.134,151.519C166.272,151.752 166.462,152.033 166.558,152.144C166.654,152.254 166.886,152.583',
  '167.073,152.875C167.261,153.167 167.549,153.589 167.714,153.812C167.879,154.036 168.067,154.325 168.134,154.455C168.2,154.585',
  '168.392,154.843 168.56,155.029C168.728,155.214 168.9,155.432 168.942,155.511C168.985,155.591 169.25,155.966',
  '169.532,156.344C169.815,156.722 170.126,157.172 170.224,157.344C170.322,157.516 170.497,157.781 170.612,157.933C170.727,158.084',
  '170.901,158.367 170.999,158.56C171.096,158.753 171.349,159.145 171.561,159.431C171.773,159.717 172.033,160.095',
  '172.139,160.272C172.245,160.449 172.437,160.706 172.566,160.844C172.695,160.981 172.906,161.262 173.036,161.469C173.165,161.675',
  '173.376,161.97 173.504,162.125C173.631,162.28 173.883,162.644 174.064,162.935C174.245,163.226 174.53,163.629',
  '174.697,163.83C174.865,164.032 175.055,164.3 175.121,164.426C175.186,164.553 175.347,164.78 175.479,164.931C175.611,165.082',
  '175.902,165.496 176.125,165.849C176.772,166.874 177.474,167.901 177.596,168.001C177.658,168.052 177.805,168.245',
  '177.924,168.431C178.043,168.616 178.289,168.93 178.472,169.128C178.654,169.327 178.882,169.611 178.979,169.76C179.075,169.909',
  '179.326,170.27 179.537,170.562C179.748,170.855 180.03,171.268 180.164,171.48C180.635,172.231 181.241,173.099',
  '181.593,173.529C181.79,173.768 182.049,174.119 182.171,174.31C182.292,174.5 182.497,174.783 182.626,174.938C182.755,175.093',
  '182.967,175.402 183.098,175.625C183.228,175.849 183.479,176.242 183.656,176.5C183.834,176.758 184.057,177.106',
  '184.153,177.273C184.249,177.441 184.419,177.68 184.532,177.805C184.645,177.93 184.874,178.246 185.041,178.507C185.339,178.975',
  '186.234,180.295 186.927,181.29C187.122,181.57 187.386,181.914 187.513,182.054C187.641,182.194 187.821,182.428',
  '187.913,182.576C188.005,182.723 188.279,183.094 188.521,183.399C188.763,183.704 189.104,184.159 189.278,184.409C189.452,184.659',
  '189.672,184.971 189.768,185.103C189.863,185.236 190.06,185.52 190.205,185.736C190.853,186.7 191.416,187.49',
  '191.638,187.745C191.77,187.896 191.967,188.178 192.077,188.37C192.187,188.562 192.379,188.831 192.504,188.969C192.629,189.106',
  '192.837,189.387 192.967,189.594C193.097,189.8 193.337,190.137 193.499,190.344C193.661,190.55 193.903,190.887',
  '194.035,191.094C194.168,191.3 194.422,191.625 194.6,191.816C194.778,192.007 194.998,192.31 195.089,192.49C195.18,192.67',
  '195.348,192.921 195.462,193.049C195.7,193.315 196.921,195.155 197.113,195.536C197.183,195.675 197.345,195.915',
  '197.473,196.067C197.703,196.341 198.294,197.179 198.917,198.11C199.095,198.376 199.292,198.67 199.354,198.763C199.417,198.857',
  '199.663,199.222 199.9,199.576C200.137,199.929 200.464,200.387 200.626,200.594C200.788,200.8 201.028,201.137',
  '201.158,201.344C201.288,201.55 201.5,201.835 201.629,201.977C201.759,202.119 201.912,202.33 201.971,202.446C202.03,202.562',
  '202.268,202.923 202.501,203.25C202.734,203.577 203.015,203.998 203.126,204.188C203.237,204.377 203.436,204.661',
  '203.568,204.819C203.701,204.978 203.908,205.282 204.029,205.496C204.15,205.71 204.371,206.03 204.521,206.208C204.671,206.386',
  '204.915,206.714 205.063,206.938C205.211,207.161 205.464,207.512 205.624,207.719C205.784,207.925 206.001,208.237',
  '206.106,208.411C206.347,208.809 206.859,209.465 207.332,209.983C208.096,210.818 208.216,211.601 207.628,211.905C207.193,212.129',
  '207.005,212.135 199.125,212.163C191.077,212.191 190.441,212.178 188.031,211.931C186.539,211.778 186.098,211.693',
  '185.312,211.409C184.986,211.29 184.395,211.106 184,210.999C183.605,210.892 182.958,210.677 182.563,210.52C182.167,210.364',
  '181.567,210.154 181.228,210.053C180.89,209.952 180.384,209.755 180.104,209.615C179.825,209.474 179.272,209.234',
  '178.876,209.082C178.48,208.93 178.013,208.712 177.839,208.597C177.462,208.349 176.997,208.109 176.561,207.937C176.189,207.79',
  '174.954,206.997 174.375,206.533C174.152,206.353 173.796,206.091 173.584,205.949C173.372,205.807 173.133,205.607',
  '173.053,205.505C172.972,205.402 172.743,205.192 172.543,205.037C172.343,204.882 172.034,204.616 171.856,204.445C170.837,203.471',
  '170.052,202.664 169.882,202.416C169.775,202.261 169.603,202.073 169.5,202C169.397,201.927 169.224,201.735',
  '169.115,201.574C169.007,201.413 168.732,201.081 168.506,200.837C167.608,199.868 166.47,198.473 165.886,197.625C165.708,197.367',
  '165.455,197.002 165.322,196.812C165.189,196.623 164.951,196.272 164.793,196.031C164.357,195.37 163.579,194.305',
  '163.377,194.094C163.278,193.991 163.047,193.704 162.864,193.457C162.681,193.209 162.425,192.872 162.295,192.707C161.897,192.201',
  '161.453,191.614 161.147,191.188C160.987,190.964 160.696,190.57 160.501,190.312C160.306,190.055 160.067,189.703',
  '159.97,189.531C159.872,189.359 159.687,189.089 159.557,188.931C159.427,188.774 159.136,188.366 158.908,188.025C158.326,187.152',
  '157.855,186.453 157.629,186.125C157.522,185.97 157.358,185.724 157.264,185.577C157.027,185.206 156.443,184.318',
  '156.025,183.693C155.832,183.404 155.557,183.039 155.414,182.881C155.272,182.723 155.02,182.397 154.856,182.156C154.427,181.527',
  '153.794,180.644 153.512,180.281C153.378,180.108 153.141,179.771 152.986,179.531C152.831,179.29 152.627,179.023',
  '152.533,178.938C152.438,178.852 152.247,178.613 152.109,178.406C151.97,178.2 151.713,177.837 151.537,177.599C151.362,177.361',
  '151.05,176.907 150.844,176.589C150.058,175.381 149.723,174.893 149.409,174.5C149.231,174.277 148.946,173.883',
  '148.775,173.625C148.604,173.367 148.373,173.03 148.26,172.875C148.04,172.573 147.727,172.109 147.146,171.226C146.945,170.921',
  '146.662,170.528 146.516,170.351C146.37,170.175 146.146,169.877 146.018,169.688C145.891,169.498 145.66,169.192',
  '145.505,169.006C145.351,168.82 145.077,168.455 144.897,168.194C144.37,167.43 143.441,166.07 143.098,165.56C142.924,165.3',
  '142.638,164.906 142.464,164.685C142.289,164.463 141.987,164.042 141.792,163.75C141.223,162.899 140.755,162.24',
  '140.504,161.938C140.375,161.783 140.191,161.53 140.094,161.375C139.998,161.22 139.703,160.812 139.439,160.469C139.175,160.125',
  '138.891,159.73 138.808,159.591C138.724,159.452 138.535,159.185 138.386,158.997C137.99,158.497 137.49,157.741',
  '137.086,157.031C136.89,156.688 136.626,156.279 136.498,156.124C136.371,155.969 136.16,155.673 136.029,155.468C135.898,155.262',
  '135.676,154.942 135.536,154.757C135.396,154.571 135.113,154.159 134.906,153.84C134.46,153.149 133.835,152.327',
  '133.462,151.938C133.313,151.783 133.071,151.496 132.924,151.301C132.187,150.323 130.717,148.819 129.812,148.118C129.623,147.971',
  '129.3,147.692 129.093,147.498C128.887,147.303 128.62,147.093 128.5,147.032C128.38,146.97 128.061,146.77 127.793,146.587C127.524,146.405',
  '127.144,146.181 126.949,146.09C126.754,146 126.284,145.774 125.906,145.59C125.439,145.361 124.974,145.193',
  '124.454,145.064C124.033,144.959 123.372,144.76 122.985,144.621C122.169,144.329 121.606,144.235 119.75,144.083C118.51,143.981',
  '116.868,143.971 98.5,143.952C84.796,143.937 78.276,143.952 77.575,143.998C76.258,144.084 75.124,144.233 74.689,144.376C73.913,144.631',
  '72.387,145.331 71.882,145.664C71.586,145.859 71.235,146.091 71.102,146.179C70.627,146.494 69.397,147.861',
  '68.84,148.694C68.249,149.575 68.131,149.837 67.902,150.774C67.551,152.212 67.557,151.96 67.524,166.375C67.507,173.68',
  '67.495,184.667 67.498,190.792C67.501,198.155 67.48,202.125 67.437,202.51C67.331,203.459 67.065,204.978 66.927,205.427C66.739,206.036',
  '65.927,207.463 65.533,207.875C65.353,208.064 65.116,208.351 65.007,208.513C64.899,208.675 64.652,208.936',
  '64.459,209.094C64.266,209.251 64.058,209.444 63.995,209.523C63.785,209.79 62.083,210.877 61.517,211.105C61.217,211.226',
  '60.842,211.39 60.683,211.471C60.049,211.792 58.699,212.013 56.674,212.125C55.453,212.193 47.488,212.191 45.062,212.122Z',
  'M254,212.12C252.485,212.031 251.479,211.932 250.906,211.815C250.188,211.668 248.73,210.981 248.067,210.477C247.812,210.284',
  '247.582,210.125 247.556,210.125C247.447,210.125 246.086,208.791 245.917,208.517C245.815,208.353 245.608,208.061',
  '245.457,207.868C245.204,207.544 244.623,206.358 244.282,205.469C244.094,204.978 243.894,204.055 243.742,202.969C243.546,201.581',
  '243.503,195.687 243.53,173.969C243.544,163.347 243.559,142.352 243.565,127.312C243.571,112.273 243.601,98.619',
  '243.631,96.969C243.672,94.787 243.666,93.432 243.609,92C243.566,90.917 243.539,89.075 243.549,87.906C243.575,84.952',
  '243.702,84.356 244.459,83.639C245.013,83.116 245.43,82.982 246.823,82.88C249.872,82.657 253.559,82.64 255.344,82.841C257.172,83.047',
  '257.642,83.149 258.781,83.59C259.159,83.737 259.689,83.935 259.958,84.03C260.227,84.126 260.584,84.298 260.751,84.412C260.918,84.527',
  '261.275,84.744 261.546,84.893C262.069,85.183 263.096,85.968 263.564,86.436C264.019,86.891 264.661,87.752',
  '264.943,88.286C265.087,88.558 265.313,88.952 265.446,89.16C265.801,89.718 265.984,90.22 266.229,91.307C266.545,92.708',
  '266.684,93.548 266.748,94.438C266.868,96.117 266.893,105.638 266.905,154.125C266.912,181.78 266.94,204.688',
  '266.966,205.031C267.021,205.743 266.919,207.845 266.776,208.938C266.653,209.878 266.536,210.317 266.275,210.815C265.743,211.83',
  '265.262,212.019 262.938,212.125C261.427,212.195 255.214,212.191 254,212.12Z M300.5,212.121C298.509,212.036',
  '297.312,211.826 296.324,211.387C296.026,211.255 295.683,211.109 295.562,211.062C295.442,211.016 295.203,210.883',
  '295.031,210.767C294.859,210.651 294.48,210.396 294.188,210.201C293.149,209.51 292.518,208.711 291.699,207.051C291.388,206.421',
  '291.09,205.752 291.037,205.562C290.873,204.985 290.566,203.08 290.493,202.188C290.444,201.583 290.426,191.371',
  '290.431,166.219C290.435,146.9 290.445,128.52 290.455,125.375L290.472,119.656 290.674,118.156C290.974,115.928',
  '291.165,114.957 291.511,113.906C291.681,113.391 291.914,112.601 292.029,112.151C292.143,111.701 292.363,111.012',
  '292.517,110.62C292.671,110.227 292.859,109.709 292.936,109.469C293.123,108.882 294.071,106.957 294.457,106.381C294.628,106.126',
  '294.878,105.678 295.013,105.385C295.148,105.093 295.337,104.738 295.433,104.598C295.529,104.458 295.727,104.119',
  '295.874,103.844C296.021,103.569 296.288,103.119 296.467,102.844C296.647,102.569 296.899,102.179 297.027,101.977C297.156,101.775',
  '297.366,101.494 297.494,101.352C297.622,101.21 297.865,100.911 298.033,100.688C298.35,100.266 298.782,99.757',
  '299.381,99.101C299.573,98.891 299.816,98.592 299.921,98.438C300.026,98.283 300.203,98.072 300.314,97.969C300.425,97.866',
  '300.628,97.641 300.764,97.469C301.252,96.855 303.021,95.054 303.407,94.778C303.623,94.624 303.815,94.459',
  '303.833,94.412C303.851,94.364 304.058,94.191 304.293,94.027C304.527,93.863 304.845,93.611 305,93.467C305.155,93.323',
  '305.422,93.111 305.594,92.996C305.766,92.881 306.033,92.67 306.188,92.529C306.509,92.234 308.239,90.918 308.452,90.806C308.53,90.765',
  '308.72,90.628 308.875,90.501C309.03,90.375 309.367,90.136 309.625,89.971C309.883,89.805 310.203,89.577 310.336,89.463C310.469,89.349',
  '310.807,89.138 311.086,88.994C311.365,88.85 311.762,88.614 311.969,88.468C312.175,88.323 312.611,88.07 312.938,87.906C313.264,87.743',
  '313.652,87.525 313.801,87.424C313.949,87.322 314.352,87.116 314.696,86.965C315.04,86.815 315.453,86.596 315.614,86.479C315.956,86.23',
  '316.307,86.048 316.656,85.939C316.794,85.896 317.26,85.695 317.693,85.492C318.125,85.289 318.808,85.026 319.21,84.907C319.612,84.789',
  '320.186,84.595 320.486,84.476C321.113,84.226 321.465,84.132 322.594,83.909C323.041,83.821 323.814,83.638',
  '324.312,83.502C324.811,83.366 325.472,83.213 325.781,83.162C326.576,83.03 329.049,82.732 330.812,82.555C331.317,82.504',
  '335.32,82.473 344.25,82.45C357.7,82.415 360.249,82.42 365.656,82.491C369.023,82.535 382.713,82.482 388.281,82.402C392.401,82.344',
  '393.914,82.465 394.919,82.934C395.582,83.245 396.059,83.852 396.25,84.632C396.356,85.063 396.451,88.874 396.417,91.312C396.384,93.706',
  '396.248,95.375 396.003,96.408C395.876,96.943 395.435,98.075 395.043,98.874C394.645,99.684 392.699,101.504',
  '391.656,102.04C391.347,102.199 391.009,102.391 390.906,102.468C390.522,102.753 390.018,102.955 388.871,103.284C387.601,103.648',
  '387.293,103.709 386.188,103.815C385.679,103.864 377.538,103.891 358.406,103.906C339.496,103.921 331.099,103.948',
  '330.531,103.996C328.861,104.137 328.06,104.279 327.344,104.563C327.103,104.658 326.549,104.841 326.112,104.969C325.521,105.143',
  '325.139,105.304 324.615,105.6C324.228,105.818 323.755,106.059 323.565,106.136C323.374,106.213 322.994,106.42',
  '322.719,106.597C322.444,106.774 322.044,107.011 321.831,107.123C321.618,107.235 321.336,107.418 321.206,107.53C321.075,107.641',
  '320.804,107.838 320.602,107.966C320.226,108.207 318.673,109.723 318.11,110.4C317.936,110.608 317.656,110.903',
  '317.488,111.054C317.32,111.205 317.14,111.411 317.088,111.511C317.036,111.611 316.847,111.867 316.667,112.081C316.488,112.294',
  '316.198,112.695 316.024,112.971C315.85,113.247 315.601,113.613 315.47,113.783C315.34,113.954 315.116,114.333',
  '314.973,114.625C314.83,114.917 314.597,115.381 314.455,115.656C314.313,115.931 314.095,116.494 313.97,116.906C313.037,119.982',
  '312.981,120.67 312.974,129.062C312.97,133.671 312.986,134.963 313.05,135.173C313.179,135.6 313.437,135.839',
  '313.986,136.041L314.469,136.219 316.312,136.207C317.327,136.201 325.3,136.201 334.031,136.207C353.593,136.221',
  '363.401,136.214 368.812,136.181C374.16,136.149 374.941,136.206 377.125,136.792C378.074,137.046 378.575,137.251',
  '379.032,137.573C379.203,137.694 379.484,137.859 379.655,137.941C380.031,138.118 380.859,138.898 381.444,139.625C381.798,140.064',
  '381.947,140.329 382.306,141.156C382.918,142.568 383.015,142.968 383.223,144.969C383.414,146.81 383.316,153.173',
  '383.064,155.263C382.944,156.251 382.435,156.792 381.384,157.048C381.008,157.139 379.048,157.152 360.5,157.184C349.242,157.203',
  '334.814,157.202 328.438,157.183C316.084,157.144 314.684,157.162 314.238,157.362C313.856,157.534 313.358,157.961',
  '313.182,158.269L313.031,158.531 313.029,166.781C313.028,171.319 313.019,180.738 313.01,187.712C313.001,194.687',
  '313.012,201.324 313.035,202.462C313.077,204.522 312.99,208.535 312.875,209.841C312.812,210.557 312.747,210.73',
  '312.35,211.226C311.771,211.948 311.395,212.055 309.156,212.127C307.213,212.19 302.033,212.187 300.5,212.121Z',
  'M645.188,212.144C644.412,212.106 642.153,211.873 641.64,211.778C641.356,211.726 640.821,211.575 640.452,211.443C640.083,211.311',
  '639.444,211.113 639.031,211.003C638.619,210.893 637.972,210.667 637.594,210.5C637.216,210.333 636.717,210.126',
  '636.487,210.04C636.256,209.953 635.846,209.741 635.576,209.567C635.306,209.394 634.903,209.17 634.681,209.069C634.459,208.968',
  '634.109,208.76 633.904,208.607C633.699,208.453 633.27,208.183 632.951,208.006C632.631,207.83 632.216,207.559',
  '632.028,207.406C631.839,207.252 631.598,207.082 631.491,207.027C631.385,206.972 631.119,206.76 630.9,206.557C630.682,206.354',
  '630.47,206.188 630.43,206.188C630.336,206.188 628.19,204.01 627.871,203.592C627.739,203.419 627.544,203.213',
  '627.437,203.134C627.33,203.055 627.142,202.831 627.019,202.636C626.896,202.441 626.623,202.111 626.413,201.903C625.602,201.101',
  '624.423,199.58 623.932,198.7C623.822,198.504 623.585,198.189 623.404,198C623.224,197.811 623.001,197.534',
  '622.908,197.383C622.815,197.233 622.632,196.994 622.501,196.852C622.37,196.71 622.115,196.355 621.934,196.062C621.754,195.77',
  '621.515,195.419 621.404,195.281C621.293,195.144 621.077,194.833 620.923,194.591C620.768,194.349 620.572,194.105',
  '620.486,194.048C620.399,193.992 620.135,193.663 619.899,193.319C619.662,192.974 619.238,192.36 618.955,191.955C618.673,191.55',
  '618.307,191.012 618.143,190.76C617.978,190.508 617.724,190.151 617.577,189.967C617.431,189.782 617.169,189.401',
  '616.997,189.12C616.824,188.838 616.556,188.46 616.401,188.278C616.116,187.945 615.732,187.408 615.085,186.438C614.89,186.145',
  '614.558,185.681 614.347,185.406C614.135,185.131 613.913,184.827 613.853,184.731C613.792,184.635 613.607,184.406',
  '613.441,184.222C613.274,184.039 613.026,183.696 612.888,183.46C612.75,183.224 612.547,182.919 612.437,182.781C612.328,182.644',
  '612.123,182.334 611.982,182.094C611.841,181.853 611.595,181.488 611.436,181.281C611.277,181.075 611.045,180.738',
  '610.922,180.531C610.798,180.325 610.608,180.072 610.5,179.969C610.392,179.866 610.166,179.554 609.998,179.277C609.83,178.999',
  '609.548,178.591 609.371,178.37C609.194,178.15 608.978,177.842 608.89,177.688C608.802,177.533 608.626,177.279',
  '608.499,177.124C608.371,176.969 608.161,176.673 608.031,176.468C607.901,176.262 607.648,175.911 607.468,175.688C607.289,175.464',
  '607.033,175.113 606.9,174.906C606.767,174.7 606.536,174.378 606.387,174.191C606.237,174.004 606.043,173.709',
  '605.955,173.535C605.867,173.361 605.676,173.05 605.531,172.844C605.386,172.637 605.136,172.24 604.976,171.961C604.816,171.681',
  '604.577,171.33 604.445,171.179C604.313,171.029 604.116,170.766 604.009,170.594C603.901,170.422 603.671,170.113',
  '603.497,169.906C603.127,169.467 602.351,168.434 601.906,167.789C601.734,167.539 601.486,167.21 601.355,167.058C601.224,166.906',
  '601.033,166.625 600.93,166.433C600.828,166.241 600.634,165.951 600.498,165.787C600.362,165.623 600.119,165.273',
  '599.957,165.01C599.794,164.747 599.541,164.382 599.395,164.2C599.248,164.017 599.04,163.702 598.932,163.499C598.824,163.297',
  '598.645,163.024 598.534,162.893C598.423,162.763 598.21,162.459 598.06,162.219C597.911,161.978 597.628,161.578',
  '597.431,161.331C597.234,161.083 596.983,160.711 596.873,160.505C596.763,160.299 596.583,160.024 596.472,159.893C596.362,159.763',
  '596.121,159.431 595.938,159.156C595.755,158.881 595.501,158.53 595.373,158.375C595.246,158.22 595.015,157.897',
  '594.861,157.656C594.706,157.416 594.501,157.148 594.406,157.062C594.311,156.977 594.106,156.709 593.951,156.469C593.796,156.228',
  '593.563,155.905 593.434,155.75C593.306,155.595 593.065,155.258 592.901,155C592.736,154.742 592.492,154.392',
  '592.358,154.222C592.224,154.053 592.044,153.774 591.957,153.603C591.871,153.432 591.666,153.149 591.503,152.974C591.34,152.799',
  '591.085,152.473 590.935,152.25C590.785,152.027 590.539,151.675 590.387,151.469C590.236,151.262 590.041,150.953',
  '589.954,150.781C589.867,150.609 589.663,150.272 589.5,150.031C589.337,149.791 589.073,149.378 588.914,149.115C588.754,148.852',
  '588.51,148.5 588.37,148.334C588.231,148.167 588.018,147.864 587.897,147.66C587.776,147.456 587.552,147.146',
  '587.399,146.972C587.064,146.59 586.583,145.934 586.023,145.094C585.793,144.75 585.523,144.373 585.421,144.256C585.32,144.139',
  '585.11,143.843 584.955,143.6C584.801,143.356 584.582,143.058 584.469,142.938C584.262,142.717 583.485,141.601',
  '582.906,140.691C582.288,139.72 581.725,138.899 581.402,138.5C581.222,138.277 580.966,137.921 580.834,137.71C580.702,137.498',
  '580.472,137.161 580.323,136.96C580.175,136.758 579.95,136.435 579.823,136.241C579.265,135.382 578.648,134.505',
  '578.38,134.188C578.22,133.998 577.956,133.661 577.793,133.438C577.629,133.214 577.406,132.916 577.295,132.775C577.184,132.634',
  '576.784,132.075 576.406,131.534C576.028,130.993 575.57,130.366 575.388,130.141C575.206,129.917 575.016,129.654',
  '574.966,129.557C574.916,129.461 574.728,129.206 574.547,128.99C574.366,128.774 574.05,128.327 573.844,127.996C573.384,127.259',
  '573.05,126.74 572.708,126.231C572.564,126.018 572.261,125.539 572.033,125.167C571.806,124.795 571.508,124.348',
  '571.371,124.175C571.235,124.002 571.023,123.691 570.901,123.483C570.78,123.276 570.587,122.991 570.472,122.85C570.357,122.709',
  '570.129,122.369 569.963,122.094C569.798,121.819 569.535,121.422 569.378,121.213C569.222,121.004 569.016,120.7',
  '568.921,120.538C568.651,120.075 568.177,119.942 567.651,120.181C567.209,120.382 567.218,120.301 567.225,124C567.229,125.805',
  '567.236,142.525 567.242,161.156C567.249,184.354 567.275,196.249 567.325,198.896C567.401,202.939 567.362,205.304',
  '567.159,208.781C567.042,210.776 567.022,210.847 566.392,211.448C565.891,211.926 565.653,211.991 564.156,212.063C562.533,212.141',
  '553.584,212.14 552.694,212.061C551.377,211.944 551.169,211.877 549.636,211.066C549.316,210.897 548.908,210.649',
  '548.73,210.516C548.552,210.383 548.294,210.192 548.156,210.093C547.765,209.809 547.204,209.257 546.856,208.812C546.681,208.589',
  '546.433,208.29 546.304,208.147C546.176,208.004 546.009,207.765 545.933,207.616C545.857,207.466 545.66,207.138',
  '545.494,206.886C545.113,206.307 544.979,205.946 544.71,204.781C544.306,203.032 544.322,203.451 544.311,194.344C544.291,176.92',
  '544.358,101.253 544.399,95.969C544.402,95.522 544.381,93.525 544.351,91.531C544.294,87.662 544.328,86.661',
  '544.563,85.303C544.709,84.454 544.8,84.211 545.13,83.769C545.445,83.349 546.05,83.041 546.816,82.911C548.296,82.659',
  '549.455,82.594 552.469,82.594C555.059,82.595 555.576,82.612 556.844,82.737C560.114,83.061 560.703,83.148',
  '561.781,83.471C562.159,83.584 562.933,83.795 563.5,83.94C564.067,84.085 564.812,84.323 565.156,84.47C565.5,84.617',
  '566.033,84.838 566.34,84.962C566.647,85.086 567.111,85.326 567.371,85.496C567.631,85.665 568.058,85.901 568.32,86.02C568.582,86.138',
  '568.905,86.332 569.039,86.45C569.172,86.569 569.464,86.774 569.688,86.907C569.911,87.039 570.459,87.437 570.906,87.79C571.916,88.587',
  '572.654,89.329 574.351,91.252C575.493,92.547 575.684,92.776 576.016,93.246C576.196,93.502 576.431,93.811',
  '576.538,93.933C576.646,94.056 576.861,94.357 577.018,94.603C577.175,94.848 577.333,95.068 577.37,95.091C577.407,95.113',
  '577.634,95.41 577.875,95.75C578.117,96.091 578.431,96.504 578.574,96.669C578.716,96.834 578.955,97.159 579.105,97.392C579.254,97.625',
  '579.496,97.969 579.641,98.155C579.897,98.483 580.015,98.642 580.86,99.805C581.076,100.101 581.401,100.527',
  '581.583,100.75C581.765,100.973 581.993,101.297 582.09,101.469C582.187,101.641 582.372,101.894 582.502,102.031C582.631,102.169',
  '582.857,102.478 583.003,102.719C583.148,102.959 583.359,103.269 583.47,103.406C583.582,103.544 583.808,103.867',
  '583.973,104.125C584.137,104.383 584.39,104.734 584.533,104.906C584.677,105.078 584.896,105.38 585.021,105.578C585.146,105.775',
  '585.372,106.089 585.523,106.275C585.675,106.46 585.931,106.818 586.094,107.069C586.256,107.32 586.494,107.653',
  '586.624,107.809C586.753,107.966 586.937,108.234 587.034,108.406C587.13,108.578 587.338,108.873 587.497,109.062C587.656,109.252',
  '587.895,109.561 588.028,109.75C588.161,109.939 588.404,110.248 588.566,110.438C588.728,110.627 588.996,110.992',
  '589.16,111.25C589.324,111.508 589.551,111.823 589.664,111.95C589.777,112.078 589.927,112.295 589.997,112.432C590.068,112.57',
  '590.251,112.838 590.406,113.027C590.56,113.216 590.816,113.576 590.976,113.826C591.135,114.077 591.414,114.464',
  '591.595,114.688C591.776,114.911 592.014,115.248 592.124,115.438C592.234,115.627 592.406,115.867 592.506,115.972C592.698,116.173',
  '593.252,116.963 593.859,117.9C594.057,118.206 594.349,118.6 594.508,118.775C594.667,118.95 594.925,119.295',
  '595.081,119.54C595.238,119.786 595.397,120.006 595.436,120.03C595.474,120.054 595.773,120.472 596.099,120.959C597.102,122.457',
  '597.363,122.826 597.584,123.058C597.701,123.181 597.902,123.45 598.031,123.656C598.16,123.862 598.399,124.214',
  '598.564,124.438C598.728,124.661 598.968,125.027 599.097,125.25C599.227,125.473 599.435,125.783 599.56,125.938C599.685,126.092',
  '599.885,126.373 600.003,126.562C600.122,126.752 600.306,127.005 600.414,127.125C600.521,127.245 600.799,127.625',
  '601.033,127.969C601.266,128.312 601.548,128.706 601.659,128.844C601.77,128.981 601.952,129.248 602.065,129.438C602.178,129.627',
  '602.373,129.908 602.5,130.062C602.626,130.217 602.808,130.47 602.904,130.625C603.201,131.105 604.202,132.439',
  '604.54,132.807C604.717,132.999 604.952,133.311 605.062,133.5C605.172,133.689 605.369,133.984 605.499,134.156C605.628,134.328',
  '605.855,134.694 606.003,134.969C606.15,135.244 606.417,135.666 606.597,135.906C606.777,136.147 606.969,136.434',
  '607.024,136.543C607.079,136.653 607.259,136.906 607.424,137.106C607.589,137.305 607.913,137.75 608.143,138.094C608.831,139.12',
  '609.103,139.509 609.451,139.962C609.632,140.199 609.845,140.506 609.924,140.644C610.002,140.782 610.272,141.151',
  '610.523,141.463C610.774,141.776 611.045,142.144 611.125,142.281C611.205,142.419 611.372,142.655 611.495,142.807C611.618,142.959',
  '611.859,143.302 612.031,143.569C612.741,144.672 613.348,145.546 613.567,145.781C613.695,145.919 613.918,146.228',
  '614.063,146.469C614.208,146.709 614.377,146.963 614.438,147.031C614.5,147.1 614.725,147.438 614.939,147.781C615.153,148.125',
  '615.46,148.561 615.622,148.75C615.783,148.939 616.003,149.22 616.11,149.375C616.216,149.53 616.405,149.769',
  '616.529,149.906C616.653,150.044 616.863,150.339 616.996,150.562C617.129,150.786 617.349,151.095 617.485,151.25C617.621,151.405',
  '617.891,151.777 618.085,152.078C618.279,152.378 618.538,152.756 618.66,152.916C618.783,153.076 618.955,153.351',
  '619.043,153.526C619.13,153.701 619.293,153.956 619.404,154.094C619.515,154.231 619.755,154.583 619.937,154.875C620.119,155.167',
  '620.414,155.564 620.592,155.758C620.771,155.951 620.995,156.247 621.091,156.414C621.188,156.582 621.37,156.845',
  '621.496,157C621.623,157.155 621.828,157.451 621.953,157.658C622.078,157.866 622.325,158.231 622.502,158.471C622.679,158.71',
  '622.922,159.074 623.043,159.279C623.163,159.484 623.392,159.795 623.553,159.97C623.713,160.146 623.925,160.442',
  '624.025,160.629C624.124,160.816 624.381,161.208 624.594,161.5C624.808,161.792 625.081,162.186 625.201,162.375C625.321,162.564',
  '625.484,162.775 625.562,162.844C625.641,162.912 625.825,163.152 625.97,163.375C626.116,163.598 626.368,163.908',
  '626.53,164.062C626.692,164.217 626.935,164.498 627.069,164.688C627.204,164.877 627.441,165.186 627.596,165.375C627.751,165.564',
  '627.994,165.915 628.137,166.155C628.28,166.394 628.493,166.716 628.609,166.868C628.726,167.021 628.901,167.303',
  '628.998,167.495C629.095,167.687 629.265,167.956 629.376,168.094C629.487,168.231 629.748,168.597 629.956,168.906C630.165,169.216',
  '630.471,169.632 630.637,169.833C630.804,170.033 630.993,170.3 631.057,170.426C631.122,170.553 631.312,170.84',
  '631.478,171.066C631.645,171.291 631.889,171.66 632.022,171.886C632.154,172.112 632.387,172.448 632.541,172.633C632.694,172.818',
  '632.915,173.138 633.031,173.344C633.268,173.762 634.144,174.596 634.42,174.665C634.665,174.727 634.885,174.574',
  '635.06,174.221C635.206,173.926 635.216,173.835 635.263,172.284C635.305,170.912 635.377,159.06 635.396,150.375C635.398,149.052',
  '635.374,135.312 635.341,119.844C635.274,88.126 635.274,87.743 635.365,86.281C635.461,84.748 635.551,84.412',
  '636.045,83.734C636.294,83.391 636.652,83.162 637.205,82.99C637.833,82.794 640.445,82.666 643.906,82.661C646.93,82.656',
  '647.725,82.696 649.562,82.942C650.836,83.113 651.221,83.205 652.118,83.552C652.552,83.72 653.126,83.935 653.395,84.03C653.664,84.125',
  '654.057,84.322 654.27,84.468C654.482,84.613 654.825,84.827 655.031,84.943C655.237,85.059 655.708,85.436 656.076,85.78C656.59,86.261',
  '656.848,86.564 657.188,87.085C657.749,87.947 657.788,88.027 658.271,89.259C658.689,90.324 658.832,90.855',
  '658.94,91.75C659.044,92.612 659.13,98.248 659.113,103.219C659.105,105.763 659.099,108.083 659.1,108.375C659.101,108.667',
  '659.1,127.202 659.098,149.562C659.095,197.347 659.094,195.828 659.129,201.625C659.153,205.555 659.141,206.351',
  '659.045,207.625C658.806,210.784 658.855,210.563 658.236,211.261C657.557,212.025 657.43,212.047 653.315,212.125C650.388,212.18',
  '646.138,212.19 645.188,212.144Z M678.583,104.785C678.371,104.737 678.005,104.584 677.77,104.446C677.536,104.308',
  '677.234,104.13 677.1,104.051C676.793,103.869 676.363,103.294 676.182,102.827C676.056,102.499 676.04,102.31',
  '675.995,100.562C675.968,99.514 675.944,96.813 675.942,94.56C675.937,90.21 675.922,89.96 675.633,89.562C675.466,89.332',
  '675.147,89.135 674.754,89.019C674.456,88.931 674.003,88.916 671.562,88.911C668.363,88.904 668.425,88.912',
  '667.727,88.432C667.152,88.037 666.849,87.72 666.528,87.176C665.896,86.105 666.033,84.903 666.859,84.272C667.362,83.889',
  '666.822,83.905 678.704,83.916C689.547,83.926 689.564,83.926 689.996,84.057C690.558,84.228 690.763,84.431',
  '690.906,84.959C691.06,85.529 691.016,86.463 690.813,86.938C690.602,87.43 690.31,87.81 689.894,88.133C688.905,88.9',
  '688.968,88.889 685.438,88.912C682.288,88.933 682.236,88.938 681.78,89.287C681.649,89.386 681.48,89.62 681.359,89.867L681.156,90.281',
  '681.125,97L681.094,103.719 680.928,104C680.837,104.155 680.696,104.343 680.615,104.419C680.209,104.797 679.331,104.955',
  '678.583,104.785Z M697.812,104.801C697.266,104.732 696.258,104.237 695.788,103.808C695.374,103.429 695.102,102.911',
  '694.986,102.281C694.924,101.938 694.908,100.073 694.914,93.625C694.921,86.248 694.932,85.366 695.024,85.009C695.163,84.465',
  '695.308,84.285 695.736,84.12C696.188,83.946 697.477,83.89 698.619,83.994C699.484,84.073 699.78,84.174 700.23,84.544C700.547,84.805',
  '701.862,86.122 702.588,86.906C702.842,87.181 703.245,87.617 703.484,87.875C703.722,88.133 703.977,88.445',
  '704.052,88.57C704.126,88.694 704.294,88.866 704.425,88.953C704.555,89.039 704.745,89.214 704.847,89.341C705.154,89.725',
  '706.146,90.724 706.306,90.809C706.506,90.916 707.178,90.907 707.452,90.792C707.573,90.742 707.753,90.594',
  '707.852,90.463C707.95,90.333 708.187,90.056 708.377,89.847C708.568,89.639 708.825,89.341 708.949,89.185C709.074,89.028',
  '709.514,88.557 709.927,88.138C710.341,87.719 710.896,87.143 711.161,86.86C712.187,85.761 712.876,85.087 713.125,84.938C713.268,84.852',
  '713.516,84.69 713.677,84.579C714.424,84.061 714.803,83.979 716.469,83.973C717.411,83.969 717.658,83.988 717.99,84.09C718.546,84.259',
  '718.711,84.433 718.836,84.983C718.927,85.386 718.938,86.335 718.938,94.423C718.938,104.436 718.964,103.825',
  '718.512,104.326C718.072,104.814 717.498,104.966 716.68,104.811C716.331,104.745 716.198,104.686 715.476,104.276C714.66,103.811',
  '714.154,103.042 714.054,102.111C714.023,101.827 714.003,99.442 714.01,96.812L714.022,92.031 713.886,91.768C713.641,91.294',
  '713.467,91.291 712.96,91.754C712.818,91.883 712.615,92.034 712.509,92.089C712.403,92.144 712.206,92.35 712.072,92.547C711.937,92.745',
  '711.451,93.292 710.992,93.764C710.532,94.236 709.889,94.922 709.562,95.29C708.785,96.165 707.891,97.05 707.656,97.177C707.522,97.25',
  '707.307,97.28 706.901,97.28L706.332,97.281 705.893,96.989C705.652,96.829 705.348,96.568 705.218,96.409C705.088,96.251',
  '704.848,96.015 704.685,95.885C704.521,95.755 704.195,95.42 703.96,95.14C703.724,94.861 703.236,94.306 702.875,93.908C702.514,93.51',
  '702.064,93.002 701.875,92.779C701.503,92.342 700.673,91.688 700.49,91.688C700.428,91.688 700.29,91.765 700.183,91.861C699.844,92.164',
  '699.824,92.373 699.884,94.969C699.914,96.241 699.928,98.707 699.914,100.45L699.89,103.62 699.73,103.893C699.642,104.044',
  '699.452,104.273 699.309,104.402C698.879,104.791 698.508,104.89 697.812,104.801Z M14.613,86.659C13.248,86.566',
  '12.87,86.513 11.597,86.239C10.57,86.017 10.062,85.843 9.435,85.499C9.182,85.36 8.805,85.172 8.597,85.082C8.389,84.991',
  '7.98,84.759 7.688,84.565C7.395,84.371 6.987,84.11 6.781,83.986C6.575,83.861 6.28,83.643 6.125,83.501C5.97,83.358',
  '5.699,83.13 5.523,82.994C5.346,82.857 5.123,82.633 5.028,82.495C4.932,82.357 4.715,82.128 4.546,81.986C3.871,81.421',
  '3.07,80.307 2.602,79.283C2.238,78.487 1.772,76.919 1.599,75.906C1.47,75.154 1.332,73.67 1.256,72.219C1.082,68.898',
  '1.13,62.476 1.336,61.552C1.46,60.994 1.81,60.264 2.07,60.02C2.369,59.74 3.123,59.328 3.534,59.221C4.437,58.985',
  '4.746,58.984 49.344,58.994C95.619,59.004 93.282,58.989 94.98,59.28C95.455,59.361 97.349,59.909 97.78,60.089C97.884,60.133',
  '98.203,60.328 98.489,60.523C98.775,60.718 99.168,60.958 99.364,61.057C99.559,61.156 99.845,61.347 100,61.482C100.155,61.617',
  '100.408,61.814 100.563,61.919C100.981,62.202 101.973,63.216 102.205,63.595C102.316,63.776 102.497,64.052',
  '102.609,64.207C102.786,64.454 102.966,64.846 103.732,66.653C103.951,67.169 104.097,67.945 104.251,69.406C104.36,70.437',
  '104.393,71.336 104.442,74.531C104.535,80.568 104.533,81.253 104.417,81.969C104.362,82.312 104.271,83.002',
  '104.217,83.5C104.101,84.562 104.05,84.78 103.805,85.264C103.526,85.817 103.072,86.109 102.008,86.42L101.469,86.578',
  '96.469,86.638C90.296,86.713 78.691,86.727 55.5,86.69C45.686,86.674 32.748,86.679 26.75,86.701C17.961,86.734',
  '15.605,86.726 14.613,86.659Z M191.438,62.622C190.217,62.598 187.363,62.575 185.094,62.571C182.786,62.566',
  '180.666,62.534 180.281,62.497C179.547,62.428 177.958,62.137 177.188,61.931C176.93,61.863 176.452,61.684 176.125,61.533C175.798,61.383',
  '175.311,61.17 175.041,61.059C174.771,60.949 174.433,60.764 174.291,60.65C174.148,60.535 173.792,60.297 173.5,60.119C173.208,59.942',
  '172.716,59.592 172.406,59.342C171.425,58.548 171.036,58.099 170.201,56.794C170.073,56.594 169.762,56.116',
  '169.509,55.731C169.256,55.346 168.978,54.891 168.891,54.719C168.804,54.547 168.615,54.237 168.47,54.031C168.326,53.825',
  '168.1,53.459 167.968,53.219C167.836,52.978 167.557,52.523 167.348,52.208C166.843,51.445 166.55,50.985 166.061,50.189C165.836,49.823',
  '165.538,49.385 165.397,49.215C165.257,49.045 165.037,48.723 164.909,48.5C164.781,48.277 164.625,48.038 164.562,47.969C164.5,47.9',
  '164.298,47.614 164.113,47.333C163.75,46.779 163.032,45.868 162.525,45.316C162.349,45.125 162.116,44.842 162.008,44.688C161.899,44.533',
  '161.578,44.157 161.296,43.853C160.364,42.852 157.726,40.24 157.328,39.924C157.113,39.753 156.938,39.589 156.938,39.56C156.938,39.53',
  '156.72,39.339 156.453,39.136C156.187,38.932 155.912,38.703 155.844,38.625C155.775,38.547 155.522,38.338 155.281,38.159C155.041,37.98',
  '154.689,37.694 154.5,37.523C154.016,37.087 152.773,36.169 152.438,36.002C152.283,35.925 152.03,35.758 151.875,35.631C151.72,35.504',
  '151.397,35.279 151.156,35.13C150.916,34.98 150.522,34.709 150.281,34.527C150.041,34.345 149.659,34.112 149.432,34.011C149.206,33.91',
  '148.762,33.671 148.445,33.48C148.128,33.289 147.765,33.1 147.638,33.059C147.51,33.019 147.069,32.81 146.656,32.594C146.244,32.379',
  '145.68,32.129 145.403,32.038C145.126,31.947 144.676,31.745 144.403,31.588C144.116,31.423 143.519,31.174 142.988,30.998C142.483,30.831',
  '141.926,30.62 141.749,30.531C141.572,30.441 140.944,30.23 140.354,30.062C139.764,29.894 139.07,29.669 138.813,29.563C138.258,29.334',
  '137.439,29.121 136.406,28.938C135.994,28.865 135.15,28.682 134.531,28.531C133.343,28.241 132.824,28.162 131.406,28.057C130.219,27.968',
  '88.972,27.868 83.312,27.94C80.958,27.97 74.644,28.002 69.281,28.01C57.979,28.028 58.315,28.042 56.219,27.463C54.25,26.92',
  '54.102,26.869 53.597,26.567C53.32,26.401 52.883,26.167 52.625,26.048C52.367,25.928 52.03,25.72 51.875,25.585C51.72,25.449',
  '51.449,25.233 51.271,25.105C50.828,24.786 49.156,23.047 48.886,22.625C48.765,22.436 48.562,22.141 48.436,21.969C48.31,21.797',
  '47.978,21.178 47.698,20.594C47.147,19.443 46.97,18.871 46.629,17.141C46.204,14.979 46.217,15.222 46.237,9.781C46.247,7.066',
  '46.281,4.559 46.313,4.211C46.381,3.463 46.659,2.534 46.943,2.105C47.345,1.498 47.919,1.175 48.804,1.056C49.474,0.967',
  '129.487,0.97 131.25,1.06C132.846,1.141 133.634,1.216 134.906,1.408C136.267,1.613 137.175,1.732 138.25,1.845C139.482,1.974',
  '140.349,2.144 141.297,2.441C141.735,2.578 142.642,2.803 143.312,2.939C143.999,3.079 144.886,3.309 145.344,3.466C145.791,3.619',
  '146.587,3.843 147.113,3.964C147.656,4.089 148.317,4.289 148.644,4.429C148.96,4.564 149.613,4.775 150.094,4.898C150.75,5.065',
  '151.133,5.205 151.628,5.46C151.99,5.646 152.581,5.889 152.94,5.998C153.3,6.108 153.903,6.34 154.28,6.514C154.658,6.688',
  '155.2,6.909 155.485,7.006C155.771,7.102 156.214,7.297 156.47,7.438C156.726,7.579 157.176,7.79 157.47,7.905C157.763,8.02',
  '158.263,8.282 158.58,8.486C158.897,8.691 159.296,8.919 159.467,8.994C159.638,9.069 160.04,9.3 160.359,9.507C160.678,9.714',
  '161.101,9.954 161.298,10.041C161.495,10.128 161.783,10.292 161.937,10.405C162.092,10.518 162.526,10.754 162.901,10.931C163.277,11.107',
  '163.727,11.361 163.901,11.494C164.076,11.627 164.425,11.837 164.676,11.961C164.928,12.084 165.35,12.336 165.614,12.521C165.878,12.705',
  '166.234,12.935 166.406,13.032C166.578,13.128 166.845,13.31 167,13.435C167.155,13.56 167.422,13.743 167.594,13.841C167.766,13.939',
  '168.075,14.151 168.281,14.312C168.488,14.474 168.909,14.775 169.219,14.982C169.528,15.19 169.838,15.422 169.906,15.5C169.975,15.577',
  '170.2,15.753 170.406,15.891C170.613,16.029 170.884,16.239 171.009,16.358C171.134,16.477 171.42,16.706 171.645,16.866C172.233,17.284',
  '173.216,18.086 173.688,18.531C173.911,18.742 174.248,19.028 174.438,19.166C174.627,19.305 174.824,19.469',
  '174.875,19.531C174.927,19.594 175.152,19.792 175.375,19.972C175.598,20.152 176.154,20.661 176.61,21.103C177.637,22.099',
  '178.364,22.775 178.602,22.956C178.827,23.126 179.943,24.257 180.531,24.911C180.772,25.179 181.208,25.643',
  '181.5,25.944C182.55,27.023 182.732,27.224 182.969,27.562C183.101,27.752 183.299,28.005 183.408,28.125C183.517,28.245',
  '183.805,28.625 184.046,28.969C184.287,29.312 184.549,29.65 184.627,29.719C184.705,29.788 184.895,30.038 185.05,30.275C185.204,30.512',
  '185.466,30.856 185.631,31.038C185.796,31.221 185.976,31.455 186.029,31.559C186.083,31.663 186.248,31.896',
  '186.395,32.077C186.542,32.258 186.83,32.645 187.033,32.938C187.237,33.23 187.524,33.618 187.671,33.8C187.818,33.982',
  '188.006,34.264 188.088,34.426C188.17,34.589 188.354,34.861 188.497,35.033C188.73,35.312 189.311,36.189 189.855,37.08C189.964,37.26',
  '190.189,37.612 190.355,37.864C190.521,38.116 190.825,38.597 191.031,38.933C191.238,39.269 191.508,39.682',
  '191.633,39.85C191.758,40.018 191.937,40.311 192.031,40.5C192.126,40.689 192.379,41.125 192.594,41.469C192.809,41.812',
  '193.057,42.244 193.146,42.427C193.234,42.611 193.395,42.898 193.503,43.067C193.61,43.235 193.863,43.739 194.065,44.187C194.266,44.636',
  '194.485,45.079 194.551,45.173C194.719,45.411 195.03,46.044 195.125,46.344C195.169,46.481 195.331,46.847 195.486,47.156C195.641,47.466',
  '195.902,48.056 196.066,48.469C196.231,48.881 196.437,49.38 196.525,49.577C196.613,49.774 196.824,50.337 196.995,50.827C197.165,51.318',
  '197.408,51.944 197.534,52.219C197.661,52.494 197.926,53.197 198.125,53.781C198.323,54.366 198.561,55.05 198.653,55.303C198.887,55.943',
  '199.168,57.215 199.255,58.031C199.373,59.138 199.264,60.242 198.983,60.785C198.835,61.072 198.052,61.846',
  '197.76,61.995C196.943,62.412 195.414,62.7 194.156,62.674C193.881,62.668 192.658,62.645 191.438,62.622Z'
].join(' ');

const CROSS_PATH = [
  'M467.406,212.124C466.032,212.076 464.769,211.939 464.188,211.776C463.998,211.723 463.562,211.551 463.219,211.395C462.875,211.239',
  '462.418,211.031 462.203,210.934C461.699,210.705 460.433,209.823 460.172,209.517C460.061,209.388 459.812,209.113',
  '459.62,208.906C459.085,208.332 458.208,206.949 457.857,206.125C457.06,204.254 457.008,203.948 456.942,200.75C456.913,199.358',
  '456.889,179.491 456.888,156.602C456.886,133.712 456.867,114.812 456.844,114.602C456.768,113.9 456.559,112.662',
  '456.435,112.177C456.266,111.514 455.84,110.345 455.632,109.969C455.243,109.269 454.65,108.386 454.35,108.06C454.175,107.87',
  '453.945,107.617 453.84,107.498C453.601,107.226 452.86,106.61 452.377,106.281C451.195,105.476 450.684,105.187',
  '450,104.938C449.605,104.794 449.115,104.608 448.913,104.526C448.373,104.307 447.796,104.204 446.318,104.064C445.103,103.95',
  '444.429,103.938 437.92,103.923C434.028,103.914 428.87,103.915 426.458,103.925C420.495,103.951 419.361,103.889',
  '417.764,103.444C416.475,103.084 416.115,102.94 415.503,102.54C415.175,102.326 414.749,102.061 414.557,101.951C414.365,101.842',
  '414.084,101.645 413.932,101.513C413.78,101.382 413.558,101.209 413.438,101.128C413.11,100.909 412.141,99.902',
  '411.908,99.538C411.795,99.363 411.592,99.085 411.457,98.922C411.077,98.463 410.2,96.681 410.096,96.156C409.946,95.4',
  '409.878,94.362 409.806,91.719C409.693,87.613 409.769,85.793 410.099,84.688C410.211,84.313 410.318,84.139',
  '410.745,83.638C411.269,83.026 411.678,82.907 414.156,82.647L415.781,82.477 421.312,82.473C424.355,82.471',
  '435.886,82.489 446.938,82.513C453.2,82.513 456.888,78.9 456.888,72.8L456.888,35.9L468.85,35.9C476.35,35.9',
  '479.936,40.2 479.936,47.6L479.936,73.9C479.936,79.1 482.3,82.545 485.375,82.545C518.213,82.521 525.502,82.535',
  '526.469,82.623C527.487,82.715 528.423,82.933 528.759,83.155C529.058,83.353 529.606,84.16 529.776,84.653C529.904,85.023',
  '529.906,85.131 529.906,89.844C529.906,94.979 529.89,95.322 529.597,96.212C529.109,97.692 528.802,98.486 528.618,98.743C528.505,98.902',
  '528.318,99.172 528.202,99.344C527.937,99.738 526.872,100.823 526.5,101.078C526.345,101.184 526.106,101.373',
  '525.969,101.497C525.831,101.621 525.438,101.874 525.095,102.059C524.752,102.243 524.331,102.484 524.158,102.592C523.72,102.869',
  '523.289,103.028 522.312,103.278C521.14,103.577 520.553,103.675 519.469,103.75C517.686,103.875 511.181,103.941',
  '501.875,103.931C493.584,103.921 492.408,103.932 491.438,104.024C489.847,104.176 489.364,104.273 488.332,104.647C487.823,104.832',
  '487.213,105.047 486.978,105.124C486.742,105.201 486.376,105.383 486.165,105.527C485.954,105.672 485.556,105.908',
  '485.281,106.051C484.657,106.377 483.504,107.318 482.839,108.043C482.111,108.837 481.279,110.079 480.985,110.807C480.697,111.524',
  '480.338,112.731 480.251,113.276C479.982,114.96 479.936,117.665 479.936,132C479.936,139.287 479.909,145.346',
  '479.874,146.188C479.824,147.389 479.801,183.694 479.837,203.656C479.844,207.563 479.779,208.745 479.489,209.938C479.331,210.588',
  '479.152,210.905 478.722,211.299C478.153,211.819 477.646,211.952 475.844,212.057C474.424,212.139 469.047,212.182',
  '467.406,212.124Z'
].join(' ');
`;

export function christmasDocument(scene: string, greeting: string, rtl: boolean) {
  // Never interpret language pack text as markup or executable source.
  const label = greeting.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>html,body,canvas{display:block;width:100%;height:100%;margin:0;overflow:hidden;background:#010906}</style>
<canvas id="scene">${label}</canvas>
<script>
${sceneScript}
const canvas = document.getElementById("scene");
playChristmasScene(canvas, '${scene === "midnight-flyby" ? "midnight-flyby" : "golden-spiral"}', canvas.textContent, ${rtl ? "true" : "false"});
</script>`;
}
