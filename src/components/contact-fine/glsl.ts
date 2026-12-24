import { CABLE, LAMP, MILLED, SUN, THICK } from "./place";
import { BRASS, ENAMEL, WOOD } from "./shape";

/**
 * The drawing programs. The board, the wall and everything that stays where it is were painted by Blender,
 * light and all (hero-concepts/contact/cable/scene.py): here they only take the shadow of the cable, the
 * light of the lamps, and what moves on them when the eye moves. The plug and the cable are painted here,
 * in the same light. Lengths as in place.ts; colours are light, and only finish() makes them those of a screen.
 */

const n = (x: number) => x.toFixed(6);
const far = Math.hypot(...SUN);
const sun = SUN.map((x) => x / far);

/** So far in front of the wall the letters stand, compared to their size. */
export const RISE = 0.024;

/** Between two points of the cable there are so many rings, and so many corners around each. */
export const LINE = 60;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** What everything has to know about the place. */
const PLACE = `${HEAD}
const float PI = 3.14159265, THICK = ${n(THICK)}, CABLE = ${n(CABLE)};
const vec3 SUN = vec3(${sun.map(n).join(", ")});
const vec2 SLIDE = -SUN.xy / SUN.z;                    // so far a shadow moves for each unit of height
uniform vec3 eye;
uniform vec4 frame;                                    // the piece of wall on the screen: its middle, half its size

/** The wall stays where it is on the screen, wherever the eye goes, and so do the words and the links. */
vec4 project(vec3 p) {
  float w = eye.z - p.z;
  return vec4(((eye.xy - frame.xy) * w + (p.xy - eye.xy) * eye.z) / frame.zw, .5 * w - .8 * p.z, w);
}
`;

const PAINT = `${PLACE}
const vec3 WALL = vec3(1.1153, 1.0948, 1.0445);        // the open wall in this light: #f3f1ec, the paper of the page
const vec3 INK = vec3(.0128, .0118, .0112), EMBER = vec3(.7605, .0513, .0116);
const float ROOMS = 5.;                                // the last of the pictures of the room, the dullest
const vec3 LAMP = vec3(1., .075, .014) * .105;

uniform vec2 boardSize;
uniform vec3 sh[9];                                    // the light of the room on something that looks any way
uniform vec3 sunlight;                                 // and of the sun
uniform vec4 piece;                                    // the piece of wall that the shadows are for
uniform vec2 spots[4];
uniform vec4 lamps;                                    // how brightly they shine
uniform vec4 thingMap, wallMap;                        // from a place on the wall to a place in the pictures
uniform sampler2D day, wallDay, room, shade, dim;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

/** Khronos PBR Neutral, the same as in Blender, then sRGB, and a little noise against stripes. */
vec3 finish(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o;
  float peak = max(c.r, max(c.g, c.b));
  if (peak >= .76) { float now = 1. - .0576 / (peak - .52); c *= now / peak; c = mix(vec3(now), c, 1. / (.15 * (peak - now) + 1.)); }
  c = mix(1.055 * pow(max(c, .0), vec3(1. / 2.4)) - .055, 12.92 * c, vec3(lessThan(c, vec3(.0031308))));
  return c + (hash(gl_FragCoord.xy) - .5) / 255.;
}
/** The way back: from a colour in a picture to the light it was. */
vec3 light(vec3 c) {
  float now = min(max(c.r, max(c.g, c.b)), .993);
  if (now >= .76) { float peak = .0576 / (1. - now) + .52, keep = .15 * (peak - now) + 1.; c = max((min(c, .993) - now) * keep + now, 0.) * peak / now; }
  float m = min(c.r, min(c.g, c.b));
  return c + (m < .04 ? .4 * sqrt(max(m, 0.)) - m : .04);
}

vec2 shadeUv(vec2 p) { return .5 + .5 * (p - piece.xy) / piece.zw; }
/** The shadow of the cable here: of the sun, and of everything else. */
vec2 shadow(vec3 p, bool onBoard) {
  vec2 s = texture(shade, shadeUv(p.xy + SLIDE * (p.z - (onBoard ? THICK : 0.)))).rg, d = texture(dim, shadeUv(p.xy)).rg;
  return onBoard ? vec2(s.g, d.g) : vec2(s.r, d.r);
}

/** How far this place is inside the board; less than nothing is outside. */
float within(vec2 p) { vec2 d = boardSize - .07 - abs(p); return min(min(d.x, d.y), 0.) == 0. ? min(d.x, d.y) + .07 : .07 - length(min(d, 0.)); }

/** What stands behind everything: the board or the wall, blurred. */
vec3 behind(vec2 p, float level) {
  float on = smoothstep(-.03 - .03 * level, .03 + .03 * level, within(p));
  vec2 q = clamp(p, -boardSize + .03, boardSize - .03);
  return on < .01 ? WALL : mix(WALL, light(textureLod(day, q * thingMap.xy + thingMap.zw, 3. + level).rgb), on);
}

/** What a mirror shows from here in this direction. The level says how dull the mirror is. */
vec3 mirror(vec3 p, vec3 d, float level) {
  float z = max(d.z, 0.); vec2 q = d.xy / (1. + z); if (d.z < 0.) q = normalize(d.xy);
  vec3 c = textureLod(room, .5 + .5 * q, level).rgb;
  float soft = .02 + .07 * level, down = smoothstep(soft, -soft, d.z); if (down <= 0.) return c;
  bool on = within(p.xy) > 0.; float high = on ? THICK : 0.; vec2 hit = p.xy + d.xy * min((p.z - high) / max(-d.z, .03), 2.5), s = shadow(vec3(hit, high), on);
  return mix(c, behind(hit, level) * (1. - .418 * s.x) * (1. - .582 * s.y), down);
}
/** The lamps that are on, in a mirror. */
vec3 sparks(vec3 p, vec3 d, float level) {
  float c = 0.;
  for (int i = 0; i < 4; i++) {
    vec3 to = vec3(spots[i] + vec2(0, ${n(LAMP)}), THICK + .10) - p; float s = length(to), wide = .10 / s + .02 + .07 * level;
    c += lamps[i] * smoothstep(1. - .5 * wide * wide, 1. - .125 * wide * wide, dot(d, to) / s) * min(1., .012 / (wide * wide));
  }
  return c * vec3(3.4, .62, .10);
}

/** The light of the room and of the wall behind on something that looks this way. */
vec3 falls(vec3 p, vec3 m) {
  vec3 c = sh[0] + sh[1] * m.y + sh[2] * m.z + sh[3] * m.x + sh[4] * m.x * m.y + sh[5] * m.y * m.z + sh[6] * (3. * m.z * m.z - 1.) + sh[7] * m.x * m.z + sh[8] * (m.x * m.x - m.y * m.y);
  return max(c, 0.) + (.5 - .5 * m.z) * behind(p.xy, 3.) * .92;
}
/** What the lamps throw on it. */
vec3 glow(vec3 p, vec3 m) {
  float c = 0.;
  for (int i = 0; i < 4; i++) {
    vec3 to = vec3(spots[i] + vec2(0, ${n(LAMP)}), THICK + .24) - p; float d2 = dot(to, to);
    c += lamps[i] * max(dot(m, to) / sqrt(d2) + .05, 0.) / (d2 + .02);
  }
  return c * LAMP;
}

float fresnel(float see, float base) { return base + (1. - base) * pow(1. - clamp(see, 0., 1.), 5.); }
/** The sun itself in something shiny: how rough it is, and how much it mirrors from the front. */
float glint(vec3 m, vec3 v, float rough, float base) {
  float l = dot(m, SUN), see = max(dot(m, -v), .02); if (l <= 0.) return 0.;
  vec3 h = normalize(SUN - v); float a = rough * rough + .0096, k = max(dot(m, h), 0.), d = k * k * (a * a - 1.) + 1., q = a * .5;
  return a * a / (d * d) * fresnel(dot(h, -v), base) / (4. * mix(l, 1., q) * mix(see, 1., q)) * l;
}
/** Turns what looks away from the eye, at the very edge of a shape, just far enough back. */
vec3 facing(vec3 m, vec3 v) { float a = dot(m, v); return a > -.02 ? normalize(m - v * (a + .02)) : m; }
/** Which picture of the room belongs to this roughness. */
float level(float rough) { return rough < .12 ? rough / .12 : rough < .24 ? 1. + (rough - .12) / .12 : rough < .42 ? 2. + (rough - .24) / .18 : rough < .65 ? 3. + (rough - .42) / .23 : min(ROOMS, 4. + (rough - .65) / .35); }

/** Metal turned on a lathe: fine lines around its middle spread what it mirrors outwards. */
vec3 turned(vec3 p, vec3 m, vec3 v, vec3 out_, float spread, float dull, float up) {
  vec3 c = vec3(0); float all = 0.;
  for (int i = -2; i <= 2; i++) {
    float t = float(i) / 2., share = exp(-2.4 * t * t); vec3 k = facing(normalize(m + out_ * t * spread), v);
    c += share * mirror(p, normalize(reflect(v, k) + vec3(0, up, 0)), dull); all += share;
  }
  return c / all;
}
`;

/** The light of the lamps in a picture that has all four of them on. */
const LAMPS = `
float shining(vec2 p) {
  float all = 0., some = 0.;
  for (int i = 0; i < 4; i++) { vec2 d = p - spots[i] - vec2(0, ${n(LAMP)}); float share = 1. / pow(dot(d, d) + .01, 2.); all += share; some += share * lamps[i]; }
  return some / all;
}
`;

/* ---------- the wall and what is written on it ---------- */

export const WALL_VERTEX = `${PLACE}
out vec2 at; out vec2 p;
void main() { at = vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1); p = frame.xy + at * frame.zw; gl_Position = vec4(at, 0, 1); }`;

export const WALL_FRAGMENT = `${PAINT}${LAMPS}
in vec2 at; in vec2 p;
uniform sampler2D wallMask, grain, words;
uniform vec4 around, door;                             // the pieces of wall in the pictures: around the board, around the outlet
uniform vec4 doorMap;
uniform vec4 say[6];                                   // each word: where it begins, how large it is, how much of it there is
uniform float wide[6];                                 // and how wide, compared to its size
uniform float point;                                   // the size of a point of the screen on the wall
out vec4 colour;

/** How far this place is inside a piece, from 0 at its edge to 1. */
float inside(vec4 r) { vec2 a = p - r.xy, b = r.zw - p; return smoothstep(0., .22, min(min(a.x, a.y), min(b.x, b.y))); }

/** How much of a letter is here. The place is in units of its size, from where the word begins. */
float letter(vec2 cell, vec2 em, float level) { return textureLod(words, (cell + vec2(em.x, -em.y) * 512.) / vec2(4096, 2240), level).r; }

void main() {
  vec3 c = WALL; float share = .418, red = 0.;
  float near = inside(around), out_ = inside(door);
  if (near > 0.) { vec2 uv = p * wallMap.xy + wallMap.zw; vec2 more = texture(wallMask, uv).rg; c = mix(c, light(texture(wallDay, uv).rgb), near); share = mix(share, more.r, near); red = more.g * more.g * near; }
  else if (out_ > 0.) { vec2 uv = p * doorMap.xy + doorMap.zw; c = mix(c, light(texture(wallDay, uv).rgb), out_); share = mix(share, texture(wallMask, uv).r, out_); }

  vec2 s = shadow(vec3(p, 0), false);

  // Plaster: the same scan as in Blender, and once more, smaller, for a close look.
  float fine = texture(grain, p / 4.5).r - .5, finer = (texture(grain, p.yx / 1.27 + .37).r - .5) * smoothstep(.0075, .003, point);
  float rough = 1. + fine * .34 + finer * .26;

  // The words stand a little in front of the wall: letters of thin enamelled sheet. While they change, they come out of it from left to right.
  float thrown = 0., close = 0., side = 0., top = 0., of = 0.; vec2 lean = vec2(0);
  for (int i = 0; i < 6; i++) {
    float size = say[i].z; vec2 em = (p - say[i].xy) / size;
    if (say[i].w <= 0. || em.x < -.05 || em.x > wide[i] + .07 || em.y < -.34 || em.y > .98) continue;
    float run = (em.x + float(i % 2) * 2.4) / 6.4, grown = smoothstep(run - .16, run + .08, say[i].w * 1.36 - .16); if (grown <= 0.) continue;
    vec2 cell = vec2(float(i % 2) * 2048. + 64., float(i / 2) * 704. + 512.), up = (eye.xy - p) / eye.z * grown * ${n(RISE)}, down = SLIDE * grown * ${n(RISE)}, e = vec2(max(.006, point / size), 0.);
    float level = max(log2(512. * point / size) - .4, 0.), soft = max(level, 1.4), here = smoothstep(0., .4, grown);
    thrown = max(thrown, here * max(letter(cell, em - down, soft + .5), letter(cell, em - down * .78, soft + .3)));
    close = max(close, here * letter(cell, em, max(level, 5.)));
    float rim = here * letter(cell, em + up * .74, level), face = here * letter(cell, em + up, level); side = max(side, rim);
    if (face > 0.) { top = max(top, face); of = float(i % 2); lean = vec2(letter(cell, em + up + e.xy, soft) - letter(cell, em + up - e.xy, soft), letter(cell, em + up + e.yx, soft) - letter(cell, em + up - e.yx, soft)) * grown; }
    else if (rim > 0. && top <= 0.) of = float(i % 2);
  }
  c *= rough * (1. - share * max(s.x, thrown)) * (1. - (1. - share) * (1. - (1. - s.y) * (1. - .34 * close)));
  vec3 lamp = red * shining(p) * vec3(.62, .046, .008); c += lamp;
  if (side + top > 0.) {
    vec3 v = normalize(vec3(p, 0) - eye), paint = mix(INK * .8, EMBER * .66, of), k = normalize(vec3(lean * .55 + (fine + finer * .5) * .02, 1.));
    vec2 to = normalize(eye.xy - p); vec3 wall_ = normalize(vec3(to, .12));
    // Its edge, and then its face, where the enamel mirrors a little of the room.
    c = mix(c, (paint + .016) * (falls(vec3(p, 0), wall_) + sunlight * max(dot(wall_, SUN), 0.) * (1. - s.x)) * (1. - .5 * s.y), side);
    vec3 d = reflect(v, k); vec3 face = paint * (falls(vec3(p, 0), k) * (1. - s.y) + sunlight * max(dot(k, SUN), 0.) * (1. - s.x)) + textureLod(room, .5 + .5 * d.xy / (1. + max(d.z, 0.)), 2.4).rgb * mix(.011, .03, of) * (1. - .5 * s.y) + sunlight * glint(k, v, .3, .04) * (1. - s.x) * .6;
    c = mix(c, face + lamp * paint, top);
  }
  colour = vec4(finish(c), 1);
}`;

/* ---------- the things that stay where they are ---------- */

export const THING_VERTEX = `${PLACE}
layout(location = 0) in vec3 at;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
uniform vec3 places[8];
centroid out vec3 p; centroid out vec3 m; centroid out vec3 o; flat out int kind;
void main() { o = at; p = at + places[gl_InstanceID]; m = normal; kind = int(uv.y + .5); gl_Position = project(p); }`;

export const THING_FRAGMENT = `${PAINT}${LAMPS}
centroid in vec3 p; centroid in vec3 m; centroid in vec3 o; flat in int kind;
uniform sampler2D share, lit, nearDay, nearShare;
uniform vec3 from, nearEye;                            // the picture was taken from here, and the one from close by from there
uniform vec4 map, nearMap, nearCut;
uniform float close;                                   // how much of the one from close by there is
uniform int onBoard;
out vec4 colour;

/** What shines on this thing, seen from there: only the room, and simply, because it is only for the difference. */
vec3 gleam(vec3 k, vec3 from_) {
  vec3 v = normalize(p - from_), out_ = kind == ${BRASS} ? vec3(normalize(o.xy + 1e-5), 0.) * .2 : vec3(0), c = vec3(0);
  float dull = kind == ${BRASS} ? 1.8 : kind == ${WOOD} ? 2. : .6;
  for (int i = -1; i <= 1; i++) { vec3 d = reflect(v, facing(normalize(k + out_ * float(i)), v)); c += textureLod(room, .5 + .5 * (d.z < 0. ? normalize(d.xy) : d.xy / (1. + d.z)), dull).rgb / 3.; }
  return c * (kind == ${BRASS} ? vec3(.84, .56, .265) : vec3(fresnel(dot(-v, k), kind == ${WOOD} ? .035 : .055)));
}

/** A picture knows what shines from where it was taken. From somewhere else, something else shines. */
vec3 moved(vec3 c, vec3 k, vec3 now, vec3 from_) {
  float far = length(eye - from_); if (far < .01) return c;
  // Only on what faces the visitor, and never much: at steep edges the shapes here are not exactly those in the picture.
  float open = smoothstep(.02, .22, dot(c, vec3(.3, .6, .1))) * smoothstep(-.17, .02, o.z) * smoothstep(.01, .12, far) * smoothstep(.3, .75, k.z);
  return open > 0. ? c + clamp(now - gleam(k, from_), -c * .4, c * .5 + .03) * open : c;
}
/** Where this place is in a picture that was taken from there. */
vec2 onto(vec3 from_) { return from_.xy + (p.xy - from_.xy) * from_.z / (from_.z - p.z); }

void main() {
  vec3 k = normalize(m); bool shiny = (kind == ${BRASS} || kind == ${ENAMEL} || kind == ${WOOD}) && k.z > -.2;
  vec2 uv = onto(from) * map.xy + map.zw; vec3 c = light(texture(day, uv).rgb), now = shiny ? gleam(k, eye) : vec3(0); float sun = texture(share, uv).r;
  if (shiny) c = moved(c, k, now, from);
  if (close > 0.) {
    vec2 q = onto(nearEye), un = q * nearMap.xy + nearMap.zw, d = min(q - nearCut.xy, nearCut.zw - q); vec3 b = light(texture(nearDay, un).rgb); float other = texture(nearShare, un).r, w = close * smoothstep(0., .2, min(d.x, d.y));
    if (w > 0.) { if (shiny) b = moved(b, k, now, nearEye); c = mix(c, b, w); sun = mix(sun, other, w); }
  }
  vec2 s = shadow(p, onBoard == 1);
  c *= (1. - sun * s.x) * (1. - (1. - sun) * s.y);
  float on = shining(p.xy);
  if (onBoard == 1 && on > .001) { vec3 l = texture(lit, uv).rgb; c += l * 8. * on * (1. - .7 * s.y); }
  colour = vec4(finish(c), 1);
}`;

/** The light around a lamp that is on, as an eye sees it. */
export const HALO_VERTEX = `${PLACE}
uniform vec2 spots[4];
out vec2 q; flat out int which;
void main() {
  which = gl_InstanceID; q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  gl_Position = project(vec3(spots[which] + vec2(0, ${n(LAMP)}) + q * 1.3, THICK + .16)); gl_Position.z = -gl_Position.w * .9;
}`;
export const HALO_FRAGMENT = `${HEAD}
in vec2 q; flat in int which;
uniform vec4 lamps;
out vec4 colour;
void main() {
  float r = length(q), a = (.34 * exp(-r * r * 90.) + .13 * exp(-r * 7.)) * smoothstep(1., .5, r) * lamps[which];
  colour = vec4(vec3(1., .30, .12) * a, a * .30);
}`;

/* ---------- the plug and the cable ---------- */

export const PLUG_VERTEX = `${PLACE}
layout(location = 0) in vec3 at;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
uniform mat3 turn;
uniform vec3 shoulder;
centroid out vec3 p; centroid out vec3 m; centroid out vec3 o; flat out vec3 axis; flat out int kind;
void main() { o = at; p = turn * at + shoulder; m = turn * normal; kind = int(uv.y + .5); axis = turn[2]; gl_Position = project(p); }`;

export const PLUG_FRAGMENT = `${PAINT}
centroid in vec3 p; centroid in vec3 m; centroid in vec3 o; flat in vec3 axis; flat in int kind;
uniform mat3 turn;
uniform sampler2D words, grain;
out vec4 colour;

/** The diamonds of the milled ring: how high it is here. */
float milled(vec2 a) { float u = a.x * ${n(MILLED[0] / 2)}, w = a.y * ${n(MILLED[0] * 3.4)}; return max(abs(sin(u + w)), abs(sin(u - w))); }

void main() {
  vec3 v = normalize(p - eye), k = facing(normalize(m), v), a = normalize(axis), b = k; float z = o.z;
  // What it is made of: its paint, what it mirrors from the front, how rough it is, how far fine lines spread it, and how dark its corners are.
  vec3 paint = vec3(.010), metal = vec3(.04); float rough = .22, spread = 0., coat = 0., deep = 1.;
  if (kind == 0) { paint = vec3(.018); rough = .52; deep = mix(.38, 1., smoothstep(-.012, .004, length(o.xy) - (.080 + .105 * (z + .909)))) * mix(.3, 1., smoothstep(-.93, -.919, z)); }
  else if (kind == 1) {
    // Lacquer: a thick clear coat on red. A print, as on every good plug.
    vec2 t = vec2((z + .3725) / .186, atan(o.y, o.x) * .133 / .186), px = vec2(512. + t.x * 847., 2176. + t.y * 847.);
    float ink = abs(t.x) < .5 && abs(t.y) < .05 ? textureLod(words, px / vec2(4096, 2240), max(log2(4554. * length(fwidth(o))) - .7, 0.)).r : 0.;
    paint = mix(EMBER * .64, vec3(.80, .78, .74), ink * .92); rough = .25;
    // It ran a little before it was dry, so what it mirrors is never quite straight.
    vec2 on = vec2(atan(o.y, o.x) / PI, z * 2.4); vec2 wave = vec2(textureLod(grain, on, 4.6).r, textureLod(grain, on.yx + .37, 4.6).r) - .5;
    k = facing(normalize(k + (normalize(cross(a, k)) * wave.x + a * wave.y) * .3), v); coat = fresnel(dot(-v, k), .0744);
  } else if (kind == 2) {
    vec2 at = vec2(atan(o.y, o.x), z), e = vec2(.004, .0006); float fine = max(fwidth(z), length(fwidth(o.xy)));
    float in_ = smoothstep(${n(MILLED[2] - 0.004)}, ${n(MILLED[2] + 0.001)}, z) * smoothstep(${n(MILLED[3] + 0.004)}, ${n(MILLED[3] - 0.001)}, z) * step(.13, length(o.xy)), seen = in_ * smoothstep(.012, .004, fine);
    float h = milled(at); vec2 lean = (vec2(milled(at + vec2(e.x, 0)), milled(at + vec2(0, e.y))) - h) / vec2(e.x * .1365, e.y) * ${n(MILLED[1] * 2.2)};
    b = facing(normalize(k - (normalize(cross(a, k)) * lean.x + a * lean.y) * seen), v); rough = mix(.24, mix(.30, .5, in_ - seen), in_);
    // Between its teeth the light goes to and fro and takes on more of the colour of the brass.
    paint = vec3(0); metal = mix(vec3(.84, .56, .265), vec3(.97, .61, .262), in_); deep = mix(1., mix(.5, 1.14, smoothstep(.2, .95, h)), in_);
  } else if (kind == 3) {
    paint = vec3(0); metal = vec3(.68, .67, .65); rough = .10 + .07 * textureLod(grain, vec2(atan(o.y, o.x) / PI, z * 1.7), 3.).r; spread = .03;
    deep = mix(.55, 1., smoothstep(.0, .05, z)) * mix(.7, 1., smoothstep(.002, .018, abs(z - .455)));
  }
  vec3 shine = metal + (1. - metal) * pow(1. - clamp(dot(-v, b), 0., 1.), 5.) * (kind == 0 ? .3 : 1.);
  vec3 c = paint * (falls(p, k) + sunlight * max(dot(k, SUN), 0.) + glow(p, k)) * (1. - coat);
  vec3 seen_ = turned(p, b, v, a, spread, level(rough), kind == 3 ? .115 : 0.);
  // The pin mirrors the red shoulder it stands on. Steeply below it the floor is darker, or it would melt into the white wall.
  if (kind == 3) {
    vec3 d = reflect(v, b); float up = -dot(d, a); seen_ *= mix(1., .40, smoothstep(-.12, -.7, d.y));
    if (up > .01) { vec3 to = vec3(dot(d, turn[0]), dot(d, turn[1]), 0.); seen_ = mix(seen_, EMBER * .64 * (falls(p, a) + sunlight * max(dot(a, SUN), 0.)) + .05, smoothstep(.126, .108, length(o.xy + to.xy * z / up))); }
  }
  c += (seen_ + sparks(p, reflect(v, b), level(rough))) * shine * (1. - coat) + sunlight * metal * glint(b, v, rough, 1.);
  if (kind == 1) c += mirror(p, reflect(v, k), .3) * coat + sparks(p, reflect(v, k), .3) * coat + sunlight * glint(k, v, .035, .0744);
  c *= deep;
  // The gaps between the parts.
  vec3 gap = (z + vec3(.5175, .2565, .1475)) / vec3(.007, .006, .006); vec3 near = exp(-gap * gap), wide = exp(-gap * gap * .22);
  c *= (1. - .8 * max(near.x, max(near.y, near.z))) * (1. - .92 * max(wide.x, max(wide.y, wide.z)) * smoothstep(.02, .28, abs(dot(normalize(m), a))));
  colour = vec4(finish(c), 1);
}`;

/** Three tiles of weave go around the cable. */
const TILES = 3;
const RATE = (9 * 0.82) / TILES / (2 * Math.PI * CABLE);
/** From the lowest to the highest place of the weave. */
const DEEP = 0.0405 * 0.62 * 1.06;

export const CABLE_VERTEX = `${PLACE}
layout(location = 0) in vec2 at;                       // how far along, in points of the line, and how far around, from 0 to 1
uniform vec4 line[${LINE}];                            // the fourth number: how far it is from here to the plug
uniform vec3 side[${LINE}];
uniform float thicker;
uniform sampler2D height;
centroid out vec3 p; centroid out vec3 m; centroid out vec2 t; centroid out vec3 along; centroid out vec2 ends;
void main() {
  int i = min(int(at.x), ${LINE - 4}); float f = at.x - float(i); vec3 a = line[i].xyz, b = line[i + 1].xyz, c = line[i + 2].xyz, d = line[i + 3].xyz;
  vec3 q = .5 * (2. * b + f * (c - a + f * (2. * a - 5. * b + 4. * c - d + f * (3. * b - a - 3. * c + d))));
  along = normalize(c - a + f * (2. * (2. * a - 5. * b + 4. * c - d) + 3. * f * (3. * b - a - 3. * c + d)));
  vec3 s = mix(side[i + 1], side[i + 2], f); s = normalize(s - along * dot(s, along)); vec3 o = cross(along, s);
  float turn = at.y * 2. * PI; m = s * cos(turn) + o * sin(turn);
  float l0 = line[i].w, l1 = line[i + 1].w, l2 = line[i + 2].w, l3 = line[i + 3].w;
  float end = .5 * (2. * l1 + f * (l2 - l0 + f * (2. * l0 - 5. * l1 + 4. * l2 - l3 + f * (3. * l1 - l0 - 3. * l2 + l3)))); t = vec2(at.y * ${n(TILES)}, end * ${n(RATE)}); ends = vec2(at.x, end);
  p = q + m * (CABLE + (textureLod(height, t, 0.).r - .62) * ${n(DEEP * 0.85)} + thicker);
  gl_Position = project(p);
}`;

export const CABLE_FRAGMENT = `${PAINT}
centroid in vec3 p; centroid in vec3 m; centroid in vec2 t; centroid in vec3 along; centroid in vec2 ends;
uniform sampler2D braid;
out vec4 colour;
void main() {
  vec3 v = normalize(p - eye), k = normalize(m), a = normalize(along), b = cross(a, k);
  vec3 weave = texture(braid, t, -.5).rgb; vec2 lean = (weave.rg * 2. - 1.) * vec2(1., -1.);
  vec3 bent = facing(normalize(k + (b * lean.x + a * lean.y) * 1.15), v);
  float see = clamp(dot(-v, bent), 0., 1.), edge = 1. - clamp(dot(-v, k), 0., 1.), deep = weave.b;
  // Red yarn: it takes the light softly, the sun does not reach between the strands, and its hairs shine along the edge.
  vec3 paint = EMBER * .80 * deep, light_ = falls(p, normalize(mix(k, bent, .8)));
  vec3 c = paint * (light_ * mix(.72, 1., deep) + sunlight * smoothstep(-.12, 1., dot(bent, SUN)) * smoothstep(.12, .75, deep) * step(-.05, dot(k, SUN)) * 1.04 + glow(p, k));
  c += vec3(1., .45, .30) * light_ * pow(edge, 3.5) * .10 + mirror(p, reflect(v, bent), 4.) * fresnel(see, .025) * .35 * deep;
  // Where it comes out of the wall and where it goes into the plug.
  c *= mix(.12, 1., smoothstep(.3, 1.5, ends.x)) * mix(.3, 1., smoothstep(-.004, .04, ends.y));
  colour = vec4(finish(c), 1);
}`;

/* ---------- the shadows of the cable ---------- */

/** Each short piece of the cable and the plug throws its own. Both programs draw them seen from the front, for the wall and for the board. */
const PIECE = `${HEAD}
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
const vec3 SUN = vec3(${sun.map(n).join(", ")});
const vec2 SLIDE = -SUN.xy / SUN.z;
uniform vec4 piece;
uniform float plane;
flat out vec2 pa, pb; flat out vec4 size; flat out vec2 much; out vec2 q;
void put(float reach) {
  vec2 along = pb - pa; float s = length(along); along = s > 1e-5 ? along / s : vec2(1, 0); vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  q = mix(pa, pb, c.x * .5 + .5) + along * c.x * reach + vec2(-along.y, along.x) * c.y * reach; gl_Position = vec4((q - piece.xy) / piece.zw, 0, 1);
}
`;

/** Of the sun: the higher the cable is, the further its shadow has moved, and the softer it is. */
export const SHADE_VERTEX = `${PIECE}
void main() {
  float ha = max(a.z - plane, 0.), hb = max(b.z - plane, 0.);
  pa = a.xy + SLIDE * ha; pb = b.xy + SLIDE * hb; size = vec4(a.w, b.w, .0035 + .0165 * ha, .0035 + .0165 * hb);
  much = vec2(smoothstep(-.03, .02, a.z - plane), smoothstep(-.03, .02, b.z - plane)); put(max(size.x, size.y) + 3.4 * max(size.z, size.w));
}`;
export const SHADE_FRAGMENT = `${HEAD}
flat in vec2 pa, pb; flat in vec4 size; flat in vec2 much; in vec2 q;
out vec4 colour;
float part(float x) { return 1. / (1. + exp(-1.7 * x)); }
void main() {
  vec2 ab = pb - pa; float t = clamp(dot(q - pa, ab) / max(dot(ab, ab), 1e-8), 0., 1.), d = length(q - mix(pa, pb, t)), r = mix(size.x, size.y, t), s = mix(size.z, size.w, t);
  colour = vec4((part((d + r) / s) - part((d - r) / s)) * mix(much.x, much.y, t));
}`;

/** Of the room: how much of it a round bar hides from a place on the wall. It adds up along the cable. */
export const DIM_VERTEX = `${PIECE}
uniform vec2 drift;
void main() {
  float ha = max(a.z - plane, a.w), hb = max(b.z - plane, b.w);
  pa = a.xy + drift * ha; pb = b.xy + drift * hb; size = vec4(a.w, b.w, ha, hb); much = vec2(smoothstep(-.05, .03, a.z - plane), smoothstep(-.05, .03, b.z - plane)); put(5. * max(ha, hb) + .1);
}`;
export const DIM_FRAGMENT = `${HEAD}
flat in vec2 pa, pb; flat in vec4 size; flat in vec2 much; in vec2 q;
out vec4 colour;
void main() {
  vec2 ab = pb - pa; float s = max(length(ab), 1e-5); vec2 e = ab / s; float u = dot(q - pa, e), t = clamp(u / s, 0., 1.), d = dot(q - pa, vec2(-e.y, e.x)), r = mix(size.x, size.y, t), h = mix(size.z, size.w, t), far = h * h + d * d;
  float c = r * h / far * .5 * ((s - u) / sqrt(far + (s - u) * (s - u)) + u / sqrt(far + u * u));
  colour = vec4(max(c, 0.) * mix(much.x, much.y, t) * smoothstep(25. * h * h, 9. * h * h, far));
}`;
