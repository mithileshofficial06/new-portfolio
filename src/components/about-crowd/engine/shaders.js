// Everything the graphics card runs. One sun, a pale sky, light thrown back by a paper floor.
import { SKIN } from "./people.js";

const LENS = `
uniform vec4 lens; // near, far, focus, strength
float reachOf(float z) { return lens.x * lens.y / (lens.y - z * (lens.y - lens.x)); }
/** How wide a point becomes in the lens, in half-size pixels: below 0 in front of what is sharp, above 0 behind it. */
float circle(float z) { float d = reachOf(z); return (d - lens.z) / d * lens.w; }
/** The blurred share of a pixel: its colour without what is left of it once all that is out of focus was taken out. Where the whole pixel is one surface it follows from the colour, without rounding errors. */
vec4 blurred(vec4 left, vec3 c) { vec3 all = c * (1.0 - left.a), rest = c - left.rgb, odd = abs(rest - all); return vec4(mix(all, rest, smoothstep(0.008, 0.016, max(odd.r, max(odd.g, odd.b)))), 1.0 - left.a); }
`;
/** One colour for each program, never two at once: with two, Chrome on Windows compiles the program a second time when it is first used, and nothing else is drawn meanwhile. */
const OUT = `layout(location=0) out vec4 o;
void show(vec3 c, float a) { o = vec4(c, a); }
`;

/** Shared by all that is lit. In full sun a level white surface comes out as exactly 1, so the bare floor is the page's own paper. */
const LIGHT = `
uniform vec3 eye, sun; uniform mat4 nearSun, farSun; uniform sampler2DShadow nearMap, farMap; uniform sampler2D crowd;
uniform vec4 haze; // from, to, 1 / side of the crowd map, metres across the near shadow map
uniform vec2 wide; // metres across the far shadow map, metres from its front to its back
const vec3 PAPER = vec3(0.89627, 0.87962, 0.83880), EMBER = vec3(0.76, 0.051, 0.0116), SKY = vec3(0.430, 0.442, 0.470), BOUNCE = vec3(0.43, 0.40, 0.36);
vec3 SUN() { return (1.0 - SKY) / sun.y; }
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0031308), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 film(vec3 c) { vec3 h = max(c - 0.55, 0.0); return min(c, 0.55) + 0.45 * (1.0 - exp(-h / 0.45)); }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hazed(vec3 w) { return smoothstep(haze.x, haze.y, distance(w, eye)); }
float people(vec3 w) { return texture(crowd, w.xz * haze.z + 0.5).r * 4.55; } // for each square metre
const vec2 DISC[12] = vec2[](vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621), vec2(0.962, -0.195), vec2(0.473, -0.480), vec2(0.519, 0.767), vec2(0.185, -0.893), vec2(0.507, 0.064), vec2(0.896, 0.412), vec2(-0.322, -0.933), vec2(-0.792, -0.598));
mat2 spun(float t) { float a = t * 6.2832, c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
bool closeBy(vec3 p) { vec3 d = abs(p - 0.5); return max(d.x, d.y) < 0.485 && haze.w > 0.0; }
`;

/** Shadow on people and things. */
const SHADED = `
float shaded(vec3 w, vec3 n) {
  vec3 p = (nearSun * vec4(w + n * 0.022 + sun * 0.02, 1.0)).xyz * 0.5 + 0.5; float s = 0.0;
  if (closeBy(p)) {
    mat2 m = spun(grain(gl_FragCoord.xy)) * (0.020 / haze.w);
    for (int i = 0; i < TAPS; i++) s += texture(nearMap, vec3(p.xy + m * DISC[i], p.z));
    return s / float(TAPS);
  }
  p = (farSun * vec4(w + n * 0.05 + sun * 0.05, 1.0)).xyz * 0.5 + 0.5;
  mat2 m = spun(grain(gl_FragCoord.xy)) * (0.045 / wide.x);
  for (int i = 0; i < FARTAPS; i++) s += texture(farMap, vec3(p.xy + m * DISC[i], p.z));
  return s / float(FARTAPS);
}
/** Light on a surface. gloss: how much it shines; soft: skin, which light goes into a little; rim: the pale edge of cloth. */
vec3 lit(vec3 base, vec3 w, vec3 n, float open, float gloss, float tight, float soft, float rim) {
  vec3 v = normalize(eye - w), h = normalize(sun + v);
  float d = dot(n, sun), s = shaded(w, n), dv = max(dot(n, v), 0.0);
  float in1 = max(d, 0.0), in2 = max((d + 0.32) / 1.32, 0.0);
  vec3 round = mix(vec3(in1), in2 * in2 * vec3(1.12, 0.93, 0.86), soft);
  vec3 air = mix(BOUNCE, SKY, 0.5 + 0.5 * n.y) * 1.22 * open;
  float edge = pow(1.0 - dv, 4.0);
  vec3 c = base * (SUN() * round * s + air);
  c += SUN() * s * in1 * gloss * (tight + 8.0) * 0.04 * pow(max(dot(n, h), 0.0), tight);
  c += air * edge * rim;
  return c;
}
`;

const PERSON_V = `
uniform mat4 view, carry; uniform vec4 kind; // layer of the maps, not used, how light the upper and the lower garment are in the map
out vec3 w, n; out vec2 uv; out float up, mean; out vec3 dye, tint;
vec3 parts(float v) { return vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0; }
void main() {
  body(w, n); up = w.y - i0.y;
  w = (carry * vec4(w, 1.0)).xyz; n = mat3(carry) * n; uv = map;
  uint piece = joint.w >> 5u; // 0 lower garment, 1 upper garment, 2 shoes
  dye = pow(parts(piece == 1u ? i2.x : i2.y), vec3(2.2)); mean = piece > 1u ? 0.0 : piece == 1u ? kind.z : kind.w; tint = piece == 2u ? vec3(1.0) : parts(i2.z) * 2.0;
  gl_Position = view * vec4(w, 1.0);
}`;

const PERSON_F = `
uniform sampler2DArray maps; uniform vec4 kind; uniform float mine;
in vec3 w, n; in vec2 uv; in float up, mean; in vec3 dye, tint;
void main() {
  vec4 t = texture(maps, vec3(uv, kind.x)); vec3 N = normalize(n);
  float d = max(people(w) - 0.30, 0.0), low = clamp(1.0 - up / 1.62, 0.0, 1.0), open = w.y > 1.95 ? 0.94 : 1.0 / (1.0 + d * 0.80 * low * low + d * 0.07);
#if HAIR
  float a = 1.0;
#if HAIR == 1
  a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.08) + 0.5, 0.0, 1.0); if (a < 0.02) discard;
#endif
  if (!gl_FrontFacing) N = -N;
  N = normalize(N + vec3(0.0, 0.35, 0.0));
  show(srgb(mix(film(lit(t.rgb * (mine > 0.5 ? 1.0 : 0.58), w, N, open, 0.04, 16.0, 0.0, 0.015)), PAPER, hazed(w))), a);
#else
  float cloth = mean > 0.0 ? clamp((1.0 - t.a) * 2.0, 0.0, 1.0) : 0.0, l = dot(t.rgb, vec3(0.3, 0.59, 0.11));
  vec3 base = mix(t.rgb * tint, dye * clamp(pow(l / max(mean, 0.001), 0.75), 0.30, 1.75), cloth);
  float skin = mean > 0.0 || mine > 0.5 ? (1.0 - cloth) : 0.0, gloss = mix(0.05, 0.14, skin), tight = mix(9.0, 20.0, skin);
  if (mine > 0.5) {
    skin = smoothstep(0.03, 0.12, t.r - t.b) * step(0.04, t.r); gloss = mix(0.04, 0.14, skin); tight = mix(9.0, 20.0, skin);
    if (uv.x > 0.57 && uv.x < 0.61 && uv.y > 0.965) { // the sunglasses at the desk: dark glass with a little of the sky in it
      if (!gl_FrontFacing) N = -N;
      vec3 v = normalize(eye - w), r = reflect(-v, N); float e = pow(1.0 - max(dot(N, v), 0.0), 5.0);
      show(srgb(film(vec3(0.0035) + mix(BOUNCE * 0.25, SKY * 1.5, smoothstep(0.0, 0.7, r.y)) * (0.022 + 0.16 * e) + SUN() * 0.7 * pow(max(dot(r, sun), 0.0), 160.0))), 1.0); return;
    }
  }
  show(srgb(mix(film(lit(base, w, N, open, gloss, tight, skin, mix(0.13, 0.20, skin))), PAPER, hazed(w))), 1.0);
#endif
}`;

/** Somebody small: all the light is worked out at the corners, once in the sun and once in the shade, and only the shadow in between. */
const SPECK_V = `
uniform mat4 view; out vec3 shade, sunny, there;
vec3 parts(float v) { return vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0; }
void main() {
  vec3 w, n; body(w, n); uint piece = joint.w >> 5u;
  vec3 base = tone.a > 0.5 ? pow(parts(piece == 1u ? i2.x : i2.y), vec3(2.2)) * tone.rgb * 2.0 : pow(tone.rgb, vec3(2.2)) * (piece == 2u ? vec3(1.0) : parts(i2.z) * 2.0);
  float d = max(people(w) - 0.30, 0.0), low = clamp(1.0 - (w.y - i0.y) / 1.62, 0.0, 1.0), open = w.y > 1.95 ? 0.94 : 1.0 / (1.0 + d * 0.80 * low * low + d * 0.07), far = hazed(w);
  vec3 dark = base * mix(BOUNCE, SKY, 0.5 + 0.5 * n.y) * 1.22 * open, light = dark + base * SUN() * max(dot(n, sun), 0.0);
  shade = srgb(mix(film(dark), PAPER, far)); sunny = srgb(mix(film(light), PAPER, far));
  there = (farSun * vec4(w + n * 0.05 + sun * 0.07, 1.0)).xyz * 0.5 + 0.5; gl_Position = view * vec4(w, 1.0);
}`;
const SPECK_F = `uniform sampler2DShadow farMap; in vec3 shade, sunny, there; void main() { show(mix(shade, sunny, texture(farMap, there)), 1.0); }`;

const PERSON_S = `uniform mat4 view, carry; void main() { vec3 w, n; body(w, n); gl_Position = view * carry * vec4(w, 1.0); }`;
const NOTHING = `void main() {}`;

const FLOOR_V = `layout(location=0) in vec2 at; uniform mat4 view; uniform vec3 eye; out vec3 w; void main() { w = vec3(at.x * 420.0, 0.0, at.y * 420.0); gl_Position = view * vec4(w, 1.0); }`;
const FLOOR_F = `
uniform sampler2D nearRaw, farRaw; uniform vec4 spot; in vec3 w;
vec2 turn(int i, int n) { float a = float(i) * 2.39996323; return vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / float(n)); }
/** Sharp where the feet are, softer the further away the thing is that throws it. */
float fallen(sampler2DShadow m, sampler2D raw, vec3 p, float across, float deep, float least, mat2 t) {
  float found = 0.0, sum = 0.0, r = 0.22 / across;
  for (int i = 0; i < SEARCH; i++) { float z = texture(raw, p.xy + t * turn(i, SEARCH) * r).r; if (z < p.z) { found += 1.0; sum += z; } }
  if (found < 0.5) return 1.0;
  float apart = (p.z - sum / found) * deep, soft = clamp(apart * 0.060, least, 0.40) / across, s = 0.0;
  for (int i = 0; i < PARTS; i++) s += texture(m, vec3(p.xy + t * turn(i, PARTS) * soft, p.z));
  return s / float(PARTS);
}
void main() {
  float far = hazed(w), light = 1.0; mat2 t = spun(grain(gl_FragCoord.xy));
  vec3 p = (nearSun * vec4(w, 1.0)).xyz * 0.5 + 0.5;
  if (closeBy(p)) light = fallen(nearMap, nearRaw, p, haze.w, wide.y, 0.012, t);
  else {
    p = (farSun * vec4(w, 1.0)).xyz * 0.5 + 0.5; vec3 d = abs(p - 0.5);
    if (max(d.x, d.y) < 0.495) light = fallen(farMap, farRaw, p, wide.x, wide.y, 0.05, t);
  }
  float d = max(people(w) - 0.30, 0.0), open = 1.0 / (1.0 + d * 0.42);
  vec3 c = SUN() * sun.y * light + SKY * open;
  c = mix(c, vec3(1.0), far);
  float r = distance(w.xz, spot.xy), e = max(fwidth(r), 0.001);
  vec3 base = mix(PAPER, EMBER * 1.12, (1.0 - smoothstep(spot.z - e, spot.z + e, r)) * step(0.05, spot.z));
  show(srgb(base * c), 1.0);
}`;

/** The dark right under a pair of shoes. */
const BLOB_V = `
layout(location=0) in vec2 at; layout(location=5) in vec4 i0; layout(location=6) in vec4 i1; uniform mat4 view; uniform vec3 eye; uniform vec4 haze; out vec2 p; out float k;
void main() {
  float c = cos(i0.w), s = sin(i0.w); vec2 q = at * vec2(0.40, 0.36); p = at;
  vec3 w = vec3(i0.x + q.x * c + q.y * s, 0.004, i0.z + q.y * c - q.x * s);
  k = 0.40 * step(i0.y, 0.4) * min(i1.w, 1.0) * (1.0 - smoothstep(haze.x, haze.y, distance(w, eye)));
  gl_Position = k > 0.0 ? view * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const BLOB_F = `in vec2 p; in float k; void main() { float d = max(1.0 - dot(p, p), 0.0); o = vec4(vec3(1.0 - k * d * d), 1.0); }`;

const THING_V = `
layout(location=0) in vec3 place; layout(location=1) in vec2 bent; layout(location=2) in vec2 map; uniform mat4 view, carry; out vec3 w, n; out vec2 uv;
vec3 unfold(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.xy -= sign(n.xy) * t; return normalize(n); }
void main() { w = (carry * vec4(place, 1.0)).xyz; n = mat3(carry) * unfold(bent); uv = map; gl_Position = view * vec4(w, 1.0); }`;
const THING_F = `
uniform sampler2D skin; uniform float glass; in vec3 w, n; in vec2 uv;
void main() {
  vec4 t = texture(skin, uv); vec3 N = normalize(n);
  if (glass > 0.5) {
    vec3 v = normalize(eye - w); float e = pow(1.0 - max(dot(N, v), 0.0), 4.0);
    show(srgb(film(t.rgb * 1.05 * PAPER + SKY * (0.03 + 0.4 * e))), 1.0); return;
  }
  float red = smoothstep(0.25, 0.5, t.r - t.b);
  vec3 c = lit(t.rgb * mix(1.0, 1.1, red), w, N, mix(0.25, 1.0, t.a), mix(0.16, 0.10, red), 38.0, 0.0, 0.22);
  show(srgb(mix(film(c), PAPER, hazed(w))), 1.0);
}`;

/** An umbrella that really opens: eight ribs that swing up from the shaft with cloth between them. */
const BROLLY = `
layout(location=0) in vec4 at; // angle, way out from the middle, sag between two ribs, part (0 cloth, 1 shaft)
layout(location=5) in vec4 i0; layout(location=6) in vec4 i1; layout(location=7) in vec4 i2; layout(location=8) in vec4 i3;
uniform mat4 view; uniform float size; uniform vec3 grip; out vec3 w, n; out vec4 q;
vec3 cloth(float a, float r, float sag, float k, float R) {
  float t = mix(0.055, 1.33, k), bow = 0.42 * k;
  float x = R * (r * sin(t) - 0.10 * bow * r * r) * (1.0 - 0.085 * sag * r * r * k), y = -R * (r * cos(t) + bow * 0.62 * r * r) + 0.045 * R * sag * r * k;
  x = max(x, 0.012 + 0.020 * r * (1.0 - k) * (1.0 - 0.5 * sag));
  return vec3(sin(a) * x, y, cos(a) * x);
}
void put(out vec3 W, out vec3 N) {
  float want = max(i3.z, 0.001), R = size * mix(0.62, 1.0, clamp(want, 0.0, 1.0)) , k = smoothstep(0.0, 0.42, want);
  R = size * clamp(want * 1.02, 0.30, 1.0);
  vec3 p, m;
  if (at.w < 0.5) {
    p = cloth(at.x, at.y, at.z, k, R);
    vec3 a = cloth(at.x + 0.02, at.y, at.z, k, R) - cloth(at.x - 0.02, at.y, at.z, k, R), b = cloth(at.x, at.y + 0.02, at.z, k, R) - cloth(at.x, max(at.y - 0.02, 0.0), at.z, k, R);
    m = normalize(cross(b, a) + vec3(0.0, 1e-5, 0.0)); if (at.y < 0.01) m = vec3(0.0, 1.0, 0.0);
  } else { p = vec3(sin(at.x) * 0.009, at.y, cos(at.x) * 0.009); m = vec3(sin(at.x), 0.0, cos(at.x)); }
  // the shaft goes from the hand to a point nearly over the head
  float up = p.y + (at.w < 0.5 ? 0.98 : 0.0), lean = mix(1.0, 0.30, up / 0.98), c = cos(i0.w), s = sin(i0.w);
  vec2 g = vec2(grip.x * c + grip.z * s, grip.z * c - grip.x * s) * lean * i1.w;
  W = vec3(i0.x + g.x + p.x, i0.y + grip.y * i1.w + up, i0.z + g.y + p.z); N = m; q = at;
  if (i3.z < 0.012) W = vec3(0.0, -50.0, 0.0);
}`;
const BROLLY_V = `${BROLLY} void main() { put(w, n); gl_Position = view * vec4(w, 1.0); }`;
const BROLLY_F = `
in vec3 w, n; in vec4 q;
void main() {
  vec3 N = normalize(n), v = normalize(eye - w); bool under = dot(N, v) < 0.0; if (under) N = -N;
  float rib = q.w > 0.5 ? 0.0 : 1.0 - smoothstep(0.0, 0.10, 1.0 - abs(cos(q.x * 4.0))); // the seams over the ribs
  vec3 base = q.w > 0.5 ? vec3(0.25) : vec3(0.0135, 0.0130, 0.0135) * (1.0 + 0.6 * rib);
  vec3 c = lit(base, w, N, under ? 0.35 : 1.0, under ? 0.0 : 0.045, 14.0, 0.0, 0.12);
  if (under && q.w < 0.5) c += vec3(0.004); // a little sun comes through
  show(srgb(mix(film(c), PAPER, hazed(w))), 1.0);
}`;

const FULL_V = `out vec2 uv; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
/** Half the size. Only what is out of focus is kept; what is sharp stays out of the blur, so that it cannot leave a halo. */
const DOWN_F = `${LENS}
uniform sampler2D colour, depth, left; uniform vec2 px; uniform float most; in vec2 uv; out vec4 o;
void main() {
  vec4 sum = vec4(0.0); float w = 0.0, front = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 q = uv + (vec2(i & 1, i >> 1) - 0.5) * px * SMALL * 0.5; vec3 seen = texture(colour, q).rgb;
    vec4 v = blurred(texture(left, q), seen) + vec4(seen, 1.0) * 0.001; float c = circle(texture(depth, q).r);
    sum += vec4(v.rgb, c * v.a); w += v.a; if (v.a > 0.5) front = min(front, c);
  }
  float c = front < -0.4 ? front : sum.a / w;
  o = vec4(sum.rgb / w, clamp(c / most, -1.0, 1.0) * 0.5 + 0.5);
}`;
/** Takes a share of whatever lies further away, or nearer, than this. */
const AWAY_V = `uniform float at; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(p * 2.0 - 1.0, at * 2.0 - 1.0, 1.0); }`;
const AWAY_F = `uniform float keep; out vec4 o; void main() { o = vec4(keep); }`;
/** Two layers, one at a time: what lies behind the sharp things, also a little way in behind their edges, and what floats in front of them. */
const BLUR_F = `
uniform sampler2D half1; uniform vec2 px; uniform float most; in vec2 uv; out vec4 o;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 m = texture(half1, uv); float mine = m.a * 2.0 - 1.0, own = abs(mine) * most, a = grain(gl_FragCoord.xy) * 6.2832, one = most * most / float(GATHER), edge = 0.4 / most;
  bool close = mine < -edge;
#if FORE
  vec4 sum = close ? vec4(m.rgb, 1.0) * min(one / max(own * own, 0.01), 1.0) * smoothstep(0.4, 2.2, own) : vec4(0.0);
#else
  vec4 sum = vec4(m.rgb, 1.0) * (close ? 0.02 : max(smoothstep(0.3, 1.5, own), 0.002));
#endif
  for (int i = 0; i < GATHER; i++) {
    float r = sqrt((float(i) + 0.5) / float(GATHER)) * most, t = a + float(i) * 2.39996323;
    vec4 s = texture(half1, uv + vec2(cos(t), sin(t)) * r * px); float c = s.a * 2.0 - 1.0, k = abs(c) * most;
#if FORE
    if (c < -edge) sum += vec4(s.rgb, 1.0) * smoothstep(r - 1.0, r + 1.0, k) * min(one / (k * k), 1.0) * smoothstep(0.4, 2.2, k);
#else
    if (c >= -edge) sum += vec4(s.rgb, 1.0) * (close ? 1.0 : smoothstep(r - 1.0, r + 1.0, c > mine && own > 0.5 ? min(k, own * 2.0) : k) * smoothstep(0.3, 1.5, k)); // what lies behind does not run over what is nearer
#endif
  }
#if FORE
  o = sum.a > 0.004 ? vec4(sum.rgb / sum.a, 1.0) * min(sum.a, 1.0) : vec4(0.0);
#else
  o = vec4(sum.rgb / sum.a, 1.0);
#endif
}`;
/** Takes the grain out of the blur. */
const EVEN_F = `
uniform sampler2D half1; uniform vec2 px; in vec2 uv; out vec4 o;
void main() {
  o = texture(half1, uv) * 0.2;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(i & 1, i >> 1) * 2.0 - 1.0, p = uv + d * px * 0.75, q = uv + (i < 2 ? vec2(d.x, 0.0) : vec2(0.0, i == 2 ? 1.0 : -1.0)) * px * 1.6;
    o += texture(half1, p) * 0.12 + texture(half1, q) * 0.08;
  }
}`;
const LAST_F = `${LENS}
uniform sampler2D colour, depth, left, soft, fore; in vec2 uv; out vec4 o;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 c = texture(colour, uv).rgb;
  if (lens.w > 0.05) {
    // the share of this pixel that is out of focus is taken out and put back blurred
    vec4 v = blurred(texture(left, uv), c), f = texture(fore, uv); float k = circle(texture(depth, uv).r);
    c = max(c + (texture(soft, uv).rgb * v.a - v.rgb) * (k < 0.0 ? smoothstep(2.0, 4.0, -k) : 1.0), 0.0);
    vec3 over = c * (1.0 - f.a) + f.rgb, odd = abs(over - c); c = mix(c, over, smoothstep(0.004, 0.010, max(odd.r, max(odd.g, odd.b))));
  }
  o = vec4(c + (grain(gl_FragCoord.xy) - 0.5) * 0.96 / 255.0, 1.0);
}`;

export function shaders({ taps, search, gather, small }) {
  const f = (text) => OUT + LIGHT + SHADED + text;
  return {
    near: [SKIN + PERSON_V, f(PERSON_F), { BONES: 4, HAIR: 0, TAPS: taps, FARTAPS: 4 }],
    nearHair: [SKIN + PERSON_V, f(PERSON_F), { BONES: 4, HAIR: 1, TAPS: 4, FARTAPS: 2 }],
    mid: [SKIN + PERSON_V, f(PERSON_F), { BONES: 2, HAIR: 0, TAPS: Math.min(taps, 5), FARTAPS: 3 }],
    midHair: [SKIN + PERSON_V, f(PERSON_F), { BONES: 2, HAIR: 1, TAPS: 2, FARTAPS: 1 }],
    far: [SKIN + PERSON_V, f(PERSON_F), { BONES: 2, HAIR: 0, TAPS: 3, FARTAPS: 1 }],
    farHair: [SKIN + PERSON_V, f(PERSON_F), { BONES: 2, HAIR: 2, TAPS: 1, FARTAPS: 1 }],
    tiny: [SKIN + LIGHT + SPECK_V, OUT + SPECK_F, { BONES: 1 }],
    cast: [SKIN + PERSON_S, NOTHING, { BONES: 2 }],
    castTiny: [SKIN + PERSON_S, NOTHING, { BONES: 1 }],
    floor: [FLOOR_V, OUT + LIGHT + FLOOR_F, { SEARCH: search, PARTS: search * 2 }],
    blob: [BLOB_V, OUT + BLOB_F, {}],
    thing: [THING_V, f(THING_F), { TAPS: taps, FARTAPS: 4 }],
    castThing: [THING_V, NOTHING, {}],
    brolly: [BROLLY_V, f(BROLLY_F), { TAPS: 3, FARTAPS: 2 }],
    castBrolly: [BROLLY_V, NOTHING, {}],
    down: [FULL_V, DOWN_F, { SMALL: small.toFixed(1) }],
    away: [AWAY_V, AWAY_F, {}],
    blur: [FULL_V, BLUR_F, { GATHER: gather, FORE: 0 }],
    fore: [FULL_V, BLUR_F, { GATHER: gather, FORE: 1 }],
    even: [FULL_V, EVEN_F, {}],
    last: [FULL_V, LAST_F, {}],
  };
}
