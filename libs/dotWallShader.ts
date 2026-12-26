/**
 * The wall of dots a generation is painted on. One text for both screens: the
 * app runs it as SkSL (components/Assistant/DotWall.tsx), web as GLSL
 * (src/lib/creator/dotWall.ts in riftn-web). Keep the two copies the same, and
 * to what both understand: no arrays, no integers, no bitwise.
 *
 * `u` is a place on the wall, 0 to 1 with y down. `q` is the same place measured
 * in wall heights, so the waves keep their size on a wide wall.
 */
export const DOT_WALL_SHADER = `
float dwHash(vec2 p) {
  vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float dwNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dwHash(i), dwHash(i + vec2(1.0, 0.0)), f.x), mix(dwHash(i + vec2(0.0, 1.0)), dwHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float dwFbm(vec2 p) {
  float s = 0.5 * dwNoise(p);
  p = p * 2.03 + vec2(17.3, 9.1);
  s += 0.25 * dwNoise(p);
  p = p * 2.03 + vec2(17.3, 9.1);
  return s + 0.125 * dwNoise(p) + 0.03;
}
float dwEase(float a, float b, float x) { return smoothstep(a, b, x); }

// How far a front that sets off at \`at\` seconds has passed this place, left to right.
float dwFront(vec2 u, float a, float at, float speed) {
  float ragged = (dwFbm(vec2(u.y * 2.4, at * 3.0 + 1.0)) - 0.47) * 0.34;
  return (a - at) * speed - (u.x + ragged) - 0.08;
}

// A dot while it waits: its colour, and its radius in cells.
vec4 dwWaiting(vec2 u, vec2 q, vec2 id, float t, float light, vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec3 c4) {
  float w1 = 0.5 + 0.5 * sin(q.x * 2.1 - t * 1.7 + 2.2 * dwFbm(q * 0.9 + vec2(t * 0.16, 0.0)));
  float w2 = 0.5 + 0.5 * sin(q.x * 0.9 + q.y * 3.4 + t * 1.05 + 3.0 * dwFbm(q * 0.7 - vec2(t * 0.1, t * 0.1)));
  float h = pow(w1, 1.6) * 0.62 + pow(w2, 2.2) * 0.55;
  float open = dwEase(0.0, 0.9, t * 1.6 - u.x * 0.9 - 0.15 * dwHash(id));
  float k = 4.0 * clamp(dwFbm(q * 0.62 + vec2(-t * 0.1, t * 0.05)) * 1.25 - 0.12 + h * 0.18, 0.0, 1.0);
  vec3 c = mix(c0, c1, dwEase(0.0, 1.0, k));
  c = mix(c, c2, dwEase(1.0, 2.0, k));
  c = mix(c, c3, dwEase(2.0, 3.0, k));
  c = mix(c, c4, dwEase(3.0, 4.0, k));
  c *= mix(0.74 + 0.55 * h, 1.0, light);
  return vec4(c, mix(0.15, 0.49, clamp(h * 1.3 + 0.06, 0.0, 1.0)) * open);
}

// The same dot as the picture's front passes: it takes the picture's colour
// there and swells to nearly touch the next. \`fine\` is the second, smaller grid.
vec4 dwArriving(vec4 cell, vec3 pic, vec2 u, float a, float fine, float light) {
  float f = mix(dwFront(u, a, 0.0, 1.05), dwFront(u, a, 0.62, 1.15), fine);
  float on = dwEase(0.0, 0.16, f);
  float kick = exp(-pow((f - 0.05) / 0.075, 2.0));
  float L = dot(pic, vec3(0.3, 0.59, 0.11));
  float rest = mix(mix(0.30, 0.52, dwEase(0.02, 0.55, mix(L, 1.0 - L, light))), mix(0.44, 0.62, dwEase(0.0, 0.4, L)), fine);
  return vec4(mix(cell.rgb, pic * mix(1.12, 1.0, light), on) + kick * 0.22, mix(cell.a, rest, on) + kick * 0.17);
}

// A dot's ink at this pixel: \`d\` is the way to its centre and \`soft\` one pixel, both in cells.
float dwInk(float d, float r, float soft) { return (1.0 - dwEase(r - soft, r + soft, d)) * min(1.0, r / soft); }

// How much of the finished picture shows here. \`inside\` is the way to the
// picture's nearest open edge in points, where it breaks up into dots.
float dwPicture(vec2 u, vec2 fineId, float a, float inside) {
  return dwEase(0.0, 0.3, dwFront(u, a, 1.22, 1.25)) * dwEase(-10.0, 34.0, inside - 22.0 * dwHash(fineId));
}
`;

/** Seconds from a picture's arrival until nothing on the wall moves any more. */
export const DOT_WALL_SETTLE = 2.5;
