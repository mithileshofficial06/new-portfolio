// Everybody on the square: 22 people from Microsoft's Rocketbox library, dressed differently each time,
// moving with recorded motions that the graphics card reads from a table.
import { mesh, texture } from "./gl.js";

export const PER = 16; // numbers per person sent to the graphics card
const SPAN = 66; // 22 bones, 3 texels each
const ROW = 15; // moments in one row of the table
const STRIP = 90; // rows sent to the graphics card in one go

/** Reads the motions once and writes, for 60 moments a second, where every bone takes its skin. */
export async function motionTable(gl, { meta, arrays }, pause) {
  const { moves, parent } = meta;
  const turn = arrays["moves.turn"],
    root = arrays["moves.root"];
  let total = 0;
  const list = {};
  for (const [name, m] of Object.entries(moves)) {
    const n = m.once ? m.frames * 2 - 1 : m.frames * 2;
    list[name] = {
      id: Object.keys(list).length,
      first: total,
      frames: n,
      speed: m.speed,
      once: m.once,
      name,
    };
    total += n;
  }
  const high = Math.ceil(total / ROW);
  const table = new Float32Array(ROW * SPAN * high * 4);
  const bones = parent.length;
  const rest = {};
  for (const sex of "mf") {
    const q = arrays[`rest.${sex}.turn`],
      p = arrays[`rest.${sex}.place`],
      R = [],
      off = [];
    for (let b = 0; b < bones; b++) R.push(toMatrix(q[b * 4], q[b * 4 + 1], q[b * 4 + 2], q[b * 4 + 3]));
    for (let b = 0; b < bones; b++) {
      const a = parent[b];
      const d = a < 0 ? [0, 0, 0] : [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]);
      off.push(a < 0 ? d : [0, 1, 2].map((k) => R[a][k] * d[0] + R[a][3 + k] * d[1] + R[a][6 + k] * d[2])); // in the parent's own axes
    }
    rest[sex] = { R, p, off };
  }
  const G = Array.from({ length: bones }, () => new Float64Array(9)),
    at = new Float64Array(bones * 3),
    hand = {};
  let since = performance.now();
  for (const [name, m] of Object.entries(moves)) {
    if (performance.now() - since > 7) {
      await pause();
      since = performance.now();
    }
    const { first, frames } = list[name],
      S = rest[name[0] === "f" ? "f" : "m"];
    for (let f = 0; f < frames; f++) {
      const a = m.first + (f >> 1),
        b = f & 1 ? m.first + (((f >> 1) + 1) % m.frames) : a,
        half = f & 1 ? 0.5 : 0;
      const o = (Math.floor((first + f) / ROW) * ROW * SPAN + ((first + f) % ROW) * SPAN) * 4;
      for (let k = 0; k < bones; k++) {
        let i = (a * bones + k) * 4,
          j = (b * bones + k) * 4;
        let x = turn[i],
          y = turn[i + 1],
          z = turn[i + 2],
          w = turn[i + 3];
        if (half) {
          const s = x * turn[j] + y * turn[j + 1] + z * turn[j + 2] + w * turn[j + 3] < 0 ? -1 : 1;
          x += turn[j] * s;
          y += turn[j + 1] * s;
          z += turn[j + 2] * s;
          w += turn[j + 3] * s;
        }
        const l = 1 / Math.hypot(x, y, z, w),
          g = toMatrix(x * l, y * l, z * l, w * l, G[k]),
          up = parent[k];
        if (up < 0)
          for (let c = 0; c < 3; c++) at[c] = (root[a * 3 + c] * (1 - half) + root[b * 3 + c] * half) / 16000;
        else
          for (let c = 0; c < 3; c++)
            at[k * 3 + c] =
              at[up * 3 + c] +
              G[up][c * 3] * S.off[k][0] +
              G[up][c * 3 + 1] * S.off[k][1] +
              G[up][c * 3 + 2] * S.off[k][2];
        // skin = turn now * (turn at rest)^-1, about the joint
        const R = S.R[k];
        for (let r = 0; r < 3; r++) {
          let t = at[k * 3 + r];
          for (let c = 0; c < 3; c++) {
            const v = g[r * 3] * R[c * 3] + g[r * 3 + 1] * R[c * 3 + 1] + g[r * 3 + 2] * R[c * 3 + 2];
            table[o + (k * 3 + r) * 4 + c] = v;
            t -= v * S.p[k * 3 + c];
          }
          table[o + (k * 3 + r) * 4 + 3] = t;
        }
      }
      if (f === 0) hand[name] = Array.from(at);
    }
  }
  const t = texture(gl, gl.TEXTURE_2D, {
    TEXTURE_MIN_FILTER: "NEAREST",
    TEXTURE_MAG_FILTER: "NEAREST",
    TEXTURE_WRAP_S: "CLAMP_TO_EDGE",
    TEXTURE_WRAP_T: "CLAMP_TO_EDGE",
  });
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW * SPAN, high);
  for (let y = 0; y < high; y += STRIP) {
    await pause();
    gl.bindTexture(gl.TEXTURE_2D, t);
    const rows = Math.min(STRIP, high - y),
      from = y * ROW * SPAN * 4;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, ROW * SPAN, rows, gl.RGBA, gl.FLOAT, table, from);
  }
  return { texture: t, moves: list, joints: hand };
}

/** Row by row. */
function toMatrix(x, y, z, w, m = new Float64Array(9)) {
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y - z * w);
  m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w);
  m[4] = 1 - 2 * (x * x + z * z);
  m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w);
  m[7] = 2 * (y * z + x * w);
  m[8] = 1 - 2 * (x * x + y * y);
  return m;
}

export function peopleMeshes(gl, { arrays }) {
  const out = {};
  for (const lod of ["near", "mid", "far"]) {
    const a = (k) => arrays[`${lod}.${k}`];
    const m = mesh(
      gl,
      [
        [0, a("place"), 3, gl.SHORT, true],
        [1, a("normal"), 2, gl.BYTE, true],
        [2, a("map"), 2, gl.UNSIGNED_SHORT, true],
        [3, a("joint"), 4, gl.UNSIGNED_BYTE, false, true],
        [4, a("weight"), 4, gl.UNSIGNED_BYTE, true],
      ],
      a("index"),
    );
    for (let k = 5; k < 9; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribDivisor(k, 1);
    }
    out[lod] = m;
  }
  const a = (k) => arrays[`tiny.${k}`]; // the lightest bodies carry their colours themselves and hang on one bone per point
  out.tiny = mesh(
    gl,
    [
      [0, a("place"), 3, gl.SHORT, true],
      [1, a("normal"), 2, gl.BYTE, true],
      [2, a("tone"), 4, gl.UNSIGNED_BYTE, true],
      [3, a("joint"), 4, gl.UNSIGNED_BYTE, false, true],
    ],
    a("index"),
  );
  for (let k = 5; k < 9; k++) {
    gl.enableVertexAttribArray(k);
    gl.vertexAttribDivisor(k, 1);
  }
  gl.bindVertexArray(null);
  return out;
}

/** Draws `many` people of one kind, whose numbers start at `from` in the buffer that is bound. part: 0 the body, 1 loose hair, 2 both. */
export function drawKind(gl, m, [start, solid, hair], from, many, part = 2) {
  const first = part === 1 ? start + solid : start,
    count = part === 0 ? solid : part === 1 ? hair : solid + hair;
  if (!count) return;
  for (let k = 0; k < 4; k++)
    gl.vertexAttribPointer(5 + k, 4, gl.FLOAT, false, PER * 4, (from * PER + k * 4) * 4);
  gl.drawElementsInstanced(gl.TRIANGLES, count, m.type, first * m.wide, many);
}

export const SKIN = `
layout(location=0) in vec3 place; layout(location=1) in vec2 bent; layout(location=3) in uvec4 joint;
#if BONES > 1
layout(location=2) in vec2 map; layout(location=4) in vec4 weight;
#else
layout(location=2) in vec4 tone;
#endif
layout(location=5) in vec4 i0; layout(location=6) in vec4 i1; layout(location=7) in vec4 i2; layout(location=8) in vec4 i3;
uniform sampler2D motion;
vec3 unfold(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.xy -= sign(n.xy) * t; return normalize(n); }
mat4x3 bone(int f, int b) {
  ivec2 p = ivec2((f % ${ROW}) * ${SPAN} + b * 3, f / ${ROW});
  vec4 x = texelFetch(motion, p, 0), y = texelFetch(motion, p + ivec2(1, 0), 0), z = texelFetch(motion, p + ivec2(2, 0), 0);
  return mat4x3(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z, x.w, y.w, z.w);
}
#if BONES > 1
mat4x3 pose(int f) {
  mat4x3 m = bone(f, int(joint.x)) * weight.x;
  if (weight.y > 0.0) m += bone(f, int(joint.y)) * weight.y;
#if BONES > 2
  if (weight.z > 0.0) m += bone(f, int(joint.z)) * weight.z;
  if (weight.w > 0.0) m += bone(f, int(joint.w & 31u)) * weight.w;
#else
  m *= 1.0 / max(weight.x + weight.y, 0.01);
#endif
  return m;
}
#endif
/** Somebody's point and normal, where they stand. */
void body(out vec3 w, out vec3 n) {
#if BONES > 1
  mat4x3 m = pose(int(i1.x));
  if (i1.z < 0.995) m = m * i1.z + pose(int(i1.y)) * (1.0 - i1.z);
#else
  mat4x3 m = bone(int(i1.z < 0.5 ? i1.y : i1.x), int(joint.x));
#endif
  vec3 p = m * vec4(place * 2.0, 1.0);
  n = mat3(m) * unfold(bent);
  p.xz += i3.xy * p.y; // leaning
  float c = cos(i0.w), s = sin(i0.w);
  w = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s) * i1.w + i0.xyz;
  n = normalize(vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s));
}
`;
