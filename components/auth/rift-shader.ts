/**
 * The Rift, drawn per pixel: a torn slit of light with a glimpse of somewhere
 * else inside it, arcs crawling along its edges, rays, dust falling in, and a
 * shock ring when it lights and again when it tears open round the picture.
 *
 * One shader for both apps: this text is the same in the web app
 * (src/components/app/login/rift-shader.ts, WebGL) and the mobile app
 * (components/auth/rift-shader.ts, Skia), so the Rift looks the same on both.
 * Change them together. It only uses what GLSL and SkSL share.
 *
 * `rift(p)`: p in points from the middle, y down. uT seconds since it came on
 * screen, uO seconds since it opened (negative before), uQ how far open (0-1).
 */
export const RIFT_SHADER = `
uniform vec2 uHalf;
uniform float uT;
uniform float uO;
uniform float uQ;
uniform vec3 uA;
uniform vec3 uB;

float h1(vec2 p) {
  vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fb(vec2 p) {
  return vn(p) * 0.55 + vn(p * 2.03 + 17.1) * 0.29 + vn(p * 4.1 + 41.7) * 0.16;
}
float sbox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float dust(vec2 p, float ph, float n, float sd) {
  float ang = atan(p.y * 0.72, p.x) / 6.2831853 + 0.5;
  float cell = floor(ang * n);
  float r0 = h1(vec2(cell, sd));
  float r1 = h1(vec2(cell, sd + 7.0));
  float life = fract(r0 + ph * (0.55 + 0.6 * r1));
  float rad = 10.0 + 200.0 * life * life;
  float r = length(p * vec2(1.0, 0.72));
  float across = (fract(ang * n) - (0.3 + 0.4 * r1)) / n * 6.2831853 * r;
  float len = 1.6 + 13.0 * (1.0 - life);
  float d = length(vec2(across * 1.15, (r - rad) / len));
  return exp(-d * d * 1.1) * smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.72, life) * (0.35 + 0.65 * r1);
}
vec4 rift(vec2 p) {
  float lit = smoothstep(0.52, 0.80, uT);
  float opened = step(0.0, uO);
  float o = max(uO, 0.0);
  float fade = 1.0 - smoothstep(0.35, 1.05, o) * opened;
  float r = length(p);
  vec3 col = vec3(0.0);

  float pulse = 0.5 + 0.5 * sin(uT * 3.6);
  float env = clamp(1.0 - (p.y * p.y) / (76.0 * 76.0), 0.0, 1.0);
  float sway = 0.0;
  float bite = 0.0;
  if (env > 0.0 && uQ < 0.99) {
    sway = (vn(vec2(p.y * 0.036, uT * 0.9)) - 0.5) * 6.0 * env * (1.0 - uQ);
    bite = (vn(vec2(p.y * 0.16, uT * 2.2)) - 0.5) * 3.2 + (vn(vec2(p.y * 0.42 + 9.0, uT * 3.1)) - 0.5) * 1.5;
  }
  float slit = (4.2 + 1.5 * pulse) * pow(env, 0.8) + bite * env;
  float dl = abs(p.x - sway) - slit;
  dl = env > 0.0 ? dl : length(vec2(p.x, abs(p.y) - 76.0));
  float db = sbox(p, vec2(mix(4.0, 60.0, uQ), mix(62.0, 60.0, uQ)), mix(3.0, 15.0, uQ));
  float d = mix(dl, db + bite * (1.0 - uQ) * 1.6, smoothstep(0.0, 0.25, uQ));

  float ax = max(0.0, d);
  float edge = exp(-abs(d) * 0.85);
  float near = exp(-ax * 0.16);
  float wide = exp(-ax * 0.034) * exp(-max(0.0, abs(p.y) - 40.0) * 0.012);
  float heat = lit * fade;

  if (d < 0.7 && uQ < 0.95) {
    float swirl = fb(vec2(p.x * 0.10 + uT * 0.5, p.y * 0.055 - uT * 1.5));
    vec3 inside = mix(uA * 0.55, vec3(1.0), smoothstep(0.30, 0.78, swirl)) + uB * 0.35;
    col += inside * smoothstep(0.7, -0.7, d) * (1.0 - smoothstep(0.55, 0.95, uQ)) * heat * 1.15;
  }

  col += (vec3(1.0) * edge * 1.05 + mix(uB, vec3(1.0), 0.25) * near * 0.62 + uA * wide * (0.34 + 0.08 * pulse)) * heat;

  vec2 dir = normalize(vec2(p.x, p.y * 0.55) + vec2(0.001, 0.0));
  float ray = vn(dir * 3.2 + vec2(uT * 0.45, 7.0)) * vn(dir * 7.5 + vec2(3.0, -uT * 0.6));
  ray = smoothstep(0.12, 0.95, ray * 1.7);
  col += mix(uA, uB, 0.45) * ray * exp(-ax * 0.024) * (0.42 + 0.75 * uQ * fade) * heat;

  if (env > 0.0 && uQ < 0.3 && abs(p.x) < 44.0) {
    float strike = step(0.45, h1(vec2(floor(uT * 9.0), 3.0)));
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float sgn = fi * 2.0 - 1.0;
      float off = sgn * (7.0 + 15.0 * vn(vec2(p.y * 0.035 + fi * 9.0, uT * 1.3 + fi * 5.0))) * pow(env, 0.7);
      off += (vn(vec2(p.y * 0.21 + fi * 3.0, floor(uT * 14.0) * 1.7)) - 0.5) * 9.0 * env;
      float arc = exp(-abs(p.x - sway - off) * 1.25);
      float on = mix(strike, 1.0 - strike, fi);
      col += mix(uB, vec3(1.0), 0.5) * arc * on * smoothstep(0.05, 0.4, env) * 0.75 * heat * (1.0 - smoothstep(0.0, 0.3, uQ));
    }
  }

  float inn = smoothstep(0.10, 0.55, uT);
  float ph = -uT * 0.62 + o * 2.9;
  float du = dust(p, ph, 46.0, 1.0) + dust(p, ph * 0.8 + 3.0, 31.0, 5.0) * 0.8;
  col += mix(vec3(1.0), uB, 0.4) * du * inn * (0.85 + 0.6 * uQ) * fade * smoothstep(-3.0, 6.0, d) * smoothstep(12.0, 46.0, r);

  float ig = max(0.0, uT - 0.60);
  float igOn = step(0.60, uT);
  float ring1 = exp(-abs(length(p * vec2(1.0, 0.62)) - 340.0 * ig) * 0.16) * exp(-ig * 6.5) * igOn;
  float ring2 = exp(-abs(db - 230.0 * o * o / (o + 0.12)) * 0.10) * exp(-o * 5.2) * smoothstep(0.0, 0.10, o) * opened;
  col += mix(uB, vec3(1.0), 0.35) * (ring1 * 0.8 + ring2 * 1.0);
  float fl = exp(-ig * 7.0) * igOn * 1.0 + exp(-o * 7.5) * opened * 1.25;
  col += mix(uA, vec3(1.0), 0.45) * exp(-abs(p.y) * 0.55) * exp(-abs(p.x) * 0.018) * fl;
  col += mix(uA, vec3(1.0), 0.3) * exp(-r * 0.022) * fl * 0.55;

  vec2 e = abs(p) / uHalf;
  col *= smoothstep(1.0, 0.62, e.x) * smoothstep(1.0, 0.62, e.y);
  col = 1.0 - exp(-col * 1.25);
  col += (h1(p * 3.0 + fract(uT) * 91.0) - 0.5) / 160.0 * step(0.004, col.r + col.g + col.b);
  col = clamp(col, 0.0, 1.0);
  return vec4(col, max(col.r, max(col.g, col.b)));
}
`;

/** Half the drawing's size, in points. It fades out before its edges. */
export const RIFT_HALF_W = 210;
export const RIFT_HALF_H = 270;
/** Seconds after opening when nothing of it is left to draw. */
export const RIFT_DONE_S = 1.1;
