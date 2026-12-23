// Draws one picture of the square: two shadow maps, the people and things, then the lens.
import { TAU, clamp } from "./math.js";
import { mesh, program, texture } from "./gl.js";
import { PER, drawKind } from "./people.js";
import { shaders } from "./shaders.js";

/**
 * How much each kind of machine is asked to do.
 * most: how many million pixels the picture has at most, and least: how much coarser it may get when the machine cannot keep up. dpr: finest resolution. near, far: size of the shadow maps. gather: points of the lens blur. small: how many times smaller the blur is worked out.
 * taps, search: points of the soft shadows. close, middle, tiny: from how many pixels of height somebody gets more detail.
 * shadow: which bodies throw the near shadows. feet: dark spots under the shoes, from how near. rest: the far shadows are renewed every so many pictures.
 */
export const LEVELS = {
  full: {
    most: 4.6,
    least: 0.55,
    dpr: 1.5,
    near: 2048,
    far: 4096,
    gather: 44,
    small: 2,
    taps: 8,
    search: 14,
    skin: 1024,
    close: 210,
    middle: 58,
    tiny: 27,
    shadow: "mid",
    feet: 999,
    rest: 1,
  },
  mid: {
    most: 1.7,
    least: 0.6,
    dpr: 1.25,
    near: 1536,
    far: 3072,
    gather: 26,
    small: 2,
    taps: 5,
    search: 6,
    skin: 1024,
    close: 260,
    middle: 100,
    tiny: 38,
    shadow: "far",
    feet: 30,
    rest: 2,
  },
  low: {
    most: 0.95,
    least: 0.68,
    dpr: 2,
    near: 1024,
    far: 2048,
    gather: 20,
    small: 4,
    taps: 4,
    search: 4,
    skin: 512,
    close: 320,
    middle: 150,
    tiny: 52,
    shadow: "tiny",
    feet: 8,
    rest: 2,
  },
};
/** A first guess from the name of the graphics card. While it runs, the resolution follows what the machine can do. */
export function levelFor(gl, phone) {
  const e = gl.getExtension("WEBGL_debug_renderer_info"),
    name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name)) return null; // no graphics card at all
  if (phone || /mali|adreno|powervr/i.test(name)) return "low";
  if (/nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|apple m\d/i.test(name)) return "full";
  if (/arc|apple/i.test(name)) return "mid";
  return /intel|radeon|vega/i.test(name) ? "low" : "mid";
}
/** How wide a point is in the lens, in half-size pixels, where another sixth of it counts as out of focus: from 0.4, not at all, to 2.2, altogether. */
const WIDTHS = [0, 1, 2, 3, 4, 5].map(
  (k) => 0.4 + 1.8 * (0.5 - Math.sin(Math.asin(1 - (2 * k + 1) / 6) / 3)),
);
const DEEP = 95,
  FAR = 86; // half the depth and half the width of the far shadow map, in metres
let SUN = [0, 1, 0],
  SIDE = [1, 0, 0],
  UP = [0, 0, -1]; // towards the sun, and across its light
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const SAME = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function makeRenderer(gl, { level, meta, motion, meshes, props, sim }) {
  const N = sim.N,
    set = { ...LEVELS[level] };
  const wide = gl.getExtension("EXT_texture_filter_anisotropic");
  const P = {};
  for (const [name, [v, f, d]] of Object.entries(shaders(set))) P[name] = program(gl, name, v, f, d);

  // ---------------------------------------------------------------- things that stay
  const cast = meta.cast,
    skins = texture(gl, gl.TEXTURE_2D_ARRAY, {
      TEXTURE_MIN_FILTER: "LINEAR_MIPMAP_LINEAR",
      TEXTURE_MAG_FILTER: "LINEAR",
      TEXTURE_WRAP_S: "CLAMP_TO_EDGE",
      TEXTURE_WRAP_T: "CLAMP_TO_EDGE",
    });
  gl.texStorage3D(
    gl.TEXTURE_2D_ARRAY,
    Math.log2(set.skin) + 1,
    gl.SRGB8_ALPHA8,
    set.skin,
    set.skin,
    cast.length,
  );
  if (wide) gl.texParameterf(gl.TEXTURE_2D_ARRAY, wide.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const lum = (c) => c.reduce((s, x, i) => s + (x / 255) ** 2.2 * [0.3, 0.59, 0.11][i], 0);
  const kindOf = cast.map((c, k) => [k, 0, lum(c.top), lum(c.low)]);
  const A = props.arrays;
  const thing = (n) =>
    mesh(
      gl,
      [
        [0, A[`${n}.place`], 3, gl.FLOAT],
        [1, A[`${n}.normal`], 2, gl.BYTE, true],
        [2, A[`${n}.map`], 2, gl.UNSIGNED_SHORT, true],
      ],
      A[`${n}.index`],
    );
  const desk = thing("props"),
    screen = thing("screen");
  const wood = texture(gl, gl.TEXTURE_2D, {
    TEXTURE_MIN_FILTER: "LINEAR_MIPMAP_LINEAR",
    TEXTURE_MAG_FILTER: "LINEAR",
    TEXTURE_WRAP_S: "CLAMP_TO_EDGE",
    TEXTURE_WRAP_T: "CLAMP_TO_EDGE",
  });
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.SRGB8_ALPHA8,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([120, 90, 70, 255]),
  );
  const square = mesh(
    gl,
    [[0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, gl.FLOAT]],
    new Uint16Array([0, 1, 2, 2, 1, 3]),
  );
  const blob = mesh(
    gl,
    [[0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, gl.FLOAT]],
    new Uint16Array([0, 1, 2, 2, 1, 3]),
  );
  const brolly = mesh(gl, [[0, brollyShape(), 4, gl.FLOAT]], brollyIndex());
  for (const m of [blob, brolly]) {
    gl.bindVertexArray(m.vao);
    for (let k = 5; k < 9; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribDivisor(k, 1);
    }
  }
  const empty = gl.createVertexArray();
  gl.bindVertexArray(null);

  // people first in the order they are kept in, then those near for the sharp shadows, then those in view by detail and kind
  const inst = new Float32Array((N * 3 + 4) * PER),
    buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
  const YOU = N,
    ME = N + 1;
  const crowdMap = texture(gl, gl.TEXTURE_2D, {
    TEXTURE_MIN_FILTER: "LINEAR",
    TEXTURE_MAG_FILTER: "LINEAR",
    TEXTURE_WRAP_S: "CLAMP_TO_EDGE",
    TEXTURE_WRAP_T: "CLAMP_TO_EDGE",
  });
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, sim.MAP, sim.MAP);

  const shade = (size) => {
    const t = texture(gl, gl.TEXTURE_2D, {
      TEXTURE_MIN_FILTER: "LINEAR",
      TEXTURE_MAG_FILTER: "LINEAR",
      TEXTURE_WRAP_S: "CLAMP_TO_EDGE",
      TEXTURE_WRAP_T: "CLAMP_TO_EDGE",
      TEXTURE_COMPARE_MODE: "COMPARE_REF_TO_TEXTURE",
      TEXTURE_COMPARE_FUNC: "LEQUAL",
    });
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    return { t, f, size };
  };
  const nearShade = shade(set.near),
    farShade = shade(set.far);
  const raw = gl.createSampler();
  gl.samplerParameteri(raw, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.samplerParameteri(raw, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.samplerParameteri(raw, gl.TEXTURE_COMPARE_MODE, gl.NONE);
  gl.samplerParameteri(raw, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(raw, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // ---------------------------------------------------------------- pictures the size of the window
  let W = 0,
    H = 0,
    pic = null;
  function size(w, h) {
    if (w === W && h === H) return;
    W = w;
    H = h;
    if (pic) {
      for (const t of pic.textures) gl.deleteTexture(t);
      for (const f of pic.frames) gl.deleteFramebuffer(f);
      for (const r of pic.rest) gl.deleteRenderbuffer(r);
    }
    const hw = Math.ceil(w / set.small),
      hh = Math.ceil(h / set.small);
    pic = { textures: [], frames: [], rest: [], hw, hh };
    const flat = (fmt, x, y, filter = "LINEAR") => {
      const t = texture(gl, gl.TEXTURE_2D, {
        TEXTURE_MIN_FILTER: filter,
        TEXTURE_MAG_FILTER: filter,
        TEXTURE_WRAP_S: "CLAMP_TO_EDGE",
        TEXTURE_WRAP_T: "CLAMP_TO_EDGE",
      });
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, x, y);
      pic.textures.push(t);
      return t;
    };
    const frame = (c, d) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      pic.frames.push(f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0);
      if (d) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0);
      return f;
    };
    pic.colour = flat(gl.RGBA8, w, h);
    pic.depth = flat(gl.DEPTH_COMPONENT24, w, h, "NEAREST");
    pic.whole = frame(pic.colour, pic.depth);
    pic.left = flat(gl.RGBA8, w, h);
    pic.leftF = frame(pic.left);
    pic.down = flat(gl.RGBA8, hw, hh);
    pic.downF = frame(pic.down);
    pic.soft = flat(gl.RGBA8, hw, hh);
    pic.softF = frame(pic.soft);
    pic.fore = flat(gl.RGBA8, hw, hh);
    pic.foreF = frame(pic.fore);
    pic.fore2 = flat(gl.RGBA8, hw, hh);
    pic.fore2F = frame(pic.fore2);
    pic.last = flat(gl.RGBA8, hw, hh);
    pic.lastF = frame(pic.last); // what the red computer shows
    const many = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    pic.fine = gl.createFramebuffer();
    pic.frames.push(pic.fine);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pic.fine);
    for (const [fmt, at] of [
      [gl.RGBA8, gl.COLOR_ATTACHMENT0],
      [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
    ]) {
      const r = gl.createRenderbuffer();
      pic.rest.push(r);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    }
  }

  // ---------------------------------------------------------------- small steps
  const unit = (n, target, t) => {
    gl.activeTexture(gl.TEXTURE0 + n);
    gl.bindTexture(target, t);
  };
  let frames = 0,
    using = null,
    sunNear = null,
    sunFar = null,
    across = 0,
    state = null;
  const UNITS = {
    nearMap: 0,
    farMap: 1,
    crowd: 2,
    motion: 3,
    maps: 4,
    skin: 4,
    nearRaw: 5,
    farRaw: 6,
    colour: 4,
    depth: 7,
    soft: 8,
    half1: 4,
    left: 9,
    fore: 10,
  };
  const told = new Set();
  function take(p, view) {
    const { u } = p.ready();
    gl.useProgram(p.p);
    using = p;
    if (!told.has(p)) {
      told.add(p);
      for (const [k, v] of Object.entries(UNITS)) if (u[k]) gl.uniform1i(u[k], v);
    }
    if (u.view) gl.uniformMatrix4fv(u.view, false, view);
    if (u.eye) gl.uniform3fv(u.eye, state.eye);
    if (u.sun) gl.uniform3fv(u.sun, SUN);
    if (u.nearSun) gl.uniformMatrix4fv(u.nearSun, false, sunNear);
    if (u.farSun) gl.uniformMatrix4fv(u.farSun, false, sunFar);
    if (u.haze) gl.uniform4f(u.haze, state.haze[0], state.haze[1], 1 / sim.AREA, across);
    if (u.wide) gl.uniform2f(u.wide, FAR * 2, DEEP * 2);
    if (u.carry) gl.uniformMatrix4fv(u.carry, false, SAME);
    if (u.mine) gl.uniform1f(u.mine, 0);
    if (u.lens) gl.uniform4f(u.lens, state.near, state.far, state.focus, state.blur > 0.05 ? state.blur : 0);
    return u;
  }
  /** From the sun: x to the side, y up, z away from it. */
  function fromSun(c, r) {
    const m = new Float32Array(16);
    for (let k = 0; k < 3; k++) {
      m[k * 4] = SIDE[k] / r;
      m[k * 4 + 1] = UP[k] / r;
      m[k * 4 + 2] = -SUN[k] / DEEP;
    }
    m[12] = -dot(SIDE, c) / r;
    m[13] = -dot(UP, c) / r;
    m[14] = dot(SUN, c) / DEEP;
    m[15] = 1;
    return m;
  }
  function carried(d) {
    const cx = Math.cos(d.tiltX),
      sx = Math.sin(d.tiltX),
      cz = Math.cos(d.tiltZ),
      sz = Math.sin(d.tiltZ);
    return new Float32Array([
      cz,
      cx * sz,
      sx * sz,
      0,
      -sz,
      cx * cz,
      sx * cz,
      0,
      0,
      -sx,
      cx,
      0,
      d.x,
      d.y,
      d.z,
      1,
    ]);
  }
  const point = (from) => {
    for (let k = 0; k < 4; k++)
      gl.vertexAttribPointer(5 + k, 4, gl.FLOAT, false, PER * 4, (from * PER + k * 4) * 4);
  };

  // ---------------------------------------------------------------- who is in the picture
  const lists = [0, 1, 2, 3].map(() => new Int32Array(N)),
    runs = [0, 1, 2, 3].map(() => new Int32Array(sim.kinds * 2));
  const nearRuns = new Int32Array(sim.kinds * 2);
  const copy = (i, to) => {
    let a = i * PER,
      b = to * PER;
    for (let k = 0; k < PER; k++) inst[b++] = inst[a++];
  };
  function sort(view, centre, reach) {
    const { live, ranges } = sim;
    inst.set(live);
    let at = N + 2;
    if (across) {
      const r2 = (reach * 1.5) ** 2;
      for (let k = 0; k < sim.kinds; k++) {
        nearRuns[k * 2] = at;
        for (let i = ranges[k][0]; i < ranges[k][1]; i++) {
          const dx = live[i * PER] - centre[0],
            dz = live[i * PER + 2] - centre[2];
          if (dx * dx + dz * dz < r2) copy(i, at++);
        }
        nearRuns[k * 2 + 1] = at - nearRuns[k * 2];
      }
    }
    const fx = Math.abs(state.lens[0]) + 1,
      fy = state.lens[1] + 1,
      tall = (state.height * state.lens[1] * 1.7) / 2,
      m = view;
    const many = [0, 0, 0, 0],
      first = [0, 0, 0, 0];
    for (let k = 0; k < sim.kinds; k++) {
      for (let l = 0; l < 4; l++) first[l] = many[l];
      for (let i = ranges[k][0]; i < ranges[k][1]; i++) {
        const x = live[i * PER],
          y = live[i * PER + 1] + 0.95,
          z = live[i * PER + 2],
          w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w < -1) continue;
        const cx = Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]),
          cy = Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]);
        if (cx > w + 1.15 * fx || cy > w + 1.15 * fy || w > state.haze[1] + 1) continue;
        const px =
            tall / Math.max(w, 0.3) / (1 + Math.abs((w - state.focus) / Math.max(w, 0.3)) * state.blur * 0.5),
          l = px > set.close ? 0 : px > set.middle ? 1 : px > set.tiny ? 2 : 3; // whoever is blurred needs less detail
        lists[l][many[l]++] = i;
      }
      for (let l = 0; l < 4; l++) {
        runs[l][k * 2] = first[l];
        runs[l][k * 2 + 1] = many[l] - first[l];
      }
    }
    for (let l = 0; l < 4; l++) {
      for (let k = 0; k < sim.kinds; k++) runs[l][k * 2] += at;
      for (let j = 0; j < many[l]; j++) copy(lists[l][j], at++);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, at * PER);
    out.drawn = many.slice();
  }

  function persons(lod, list, u, part = 2) {
    const m = meshes[lod];
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let k = 0; k < sim.kinds; k++)
      if (list[k * 2 + 1]) {
        if (u.kind) gl.uniform4fv(u.kind, kindOf[k]);
        drawKind(gl, m, cast[k].lods[lod], list[k * 2], list[k * 2 + 1], part);
      }
  }
  function one(u, slot, k, carry, lod = "near", part = 2) {
    gl.bindVertexArray(meshes[lod].vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (u.kind) gl.uniform4fv(u.kind, kindOf[k]);
    if (carry) {
      gl.uniformMatrix4fv(u.carry, false, carry);
      if (u.mine) gl.uniform1f(u.mine, 1);
    }
    drawKind(gl, meshes[lod], cast[k].lods[lod], slot, 1, part);
    if (carry) {
      gl.uniformMatrix4fv(u.carry, false, SAME);
      if (u.mine) gl.uniform1f(u.mine, 0);
    }
  }
  const everyone = new Int32Array(sim.kinds * 2);
  sim.ranges.forEach(([a, b], k) => {
    everyone[k * 2] = a;
    everyone[k * 2 + 1] = b - a;
  });

  function throwShadows(target, view, lod, list, carry) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.f);
    gl.viewport(0, 0, target.size, target.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    let u;
    if (lod === "tiny") {
      if (target === nearShade) {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
      }
      persons(lod, list, take(P.castTiny, view));
      gl.disable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      u = take(P.cast, view);
    } else {
      u = take(P.cast, view);
      persons(lod, list, u);
    }
    one(u, ME, cast.length - 1, carry, target === farShade ? "mid" : "near");
    if (sim.you.seen > 0.02) one(u, YOU, sim.youKind, null, "mid");
    u = take(P.castThing, view);
    gl.uniformMatrix4fv(u.carry, false, carry);
    gl.bindVertexArray(desk.vao);
    gl.drawElements(gl.TRIANGLES, desk.count, desk.type, 0);
    if (state.brollies) umbrellas(P.castBrolly, view);
  }
  function umbrellas(p, view) {
    const u = take(p, view);
    gl.uniform1f(u.size, 0.545);
    gl.uniform3fv(u.grip, state.grip);
    gl.bindVertexArray(brolly.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    point(0);
    gl.drawElementsInstanced(gl.TRIANGLES, brolly.count, brolly.type, 0, N);
  }

  // ---------------------------------------------------------------- how long each part takes, only when a test asks
  const timer = { on: false, ext: null, open: [], sum: {} };
  function mark(name) {
    if (!timer.on) return;
    const e = (timer.ext ??= gl.getExtension("EXT_disjoint_timer_query_webgl2"));
    if (!e) return;
    if (timer.busy) gl.endQuery(e.TIME_ELAPSED_EXT);
    timer.busy = name;
    if (!name) return;
    const q = gl.createQuery();
    gl.beginQuery(e.TIME_ELAPSED_EXT, q);
    timer.open.push([name, q]);
  }
  timer.read = () => {
    timer.open = timer.open.filter(([name, q]) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      (timer.sum[name] ??= []).push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
      return false;
    });
    return Object.fromEntries(
      Object.entries(timer.sum).map(([k, v]) => [k, +v.sort((a, b) => a - b)[v.length >> 1].toFixed(2)]),
    );
  };

  // ---------------------------------------------------------------- one picture
  const out = {
    timer,
    set,
    size,
    draw,
    skin,
    woods,
    ready,
    warm,
    rested,
    rehearse,
    drawn: [0, 0, 0, 0],
    programs: P,
  };
  /** state: view, eye, look (what the camera looks at), lens [x, y], near, far, focus, blur (pixels), haze, height, grip, brollies */
  function draw(s) {
    state = s;
    SUN = s.sun;
    SIDE = ((v) => v.map((x) => x / Math.hypot(...v)))([SUN[2], 0, -SUN[0]]);
    UP = [
      SUN[1] * SIDE[2] - SUN[2] * SIDE[1],
      SUN[2] * SIDE[0] - SUN[0] * SIDE[2],
      SUN[0] * SIDE[1] - SUN[1] * SIDE[0],
    ];
    const { view, look } = s,
      carry = carried(sim.dais),
      reach = clamp(s.away * 0.55, 8, 34);
    across = s.away < 42 ? reach * 2 : 0;
    // the sharp shadow map moves in whole steps, so that edges do not swim
    const step = (reach * 2) / set.near,
      a = Math.round(dot(SIDE, look) / step) * step,
      b = Math.round(dot(UP, look) / step) * step,
      c = dot(SUN, look);
    const centre = [0, 1, 2].map((k) => SIDE[k] * a + UP[k] * b + SUN[k] * c);
    sunNear = fromSun(centre, reach);
    const renew = !sunFar || s.fresh || frames % set.rest === 0;
    if (renew) sunFar = fromSun([look[0] * 0.5, 0, look[2] * 0.5], FAR);
    frames++;
    sort(view, look, reach);
    unit(2, gl.TEXTURE_2D, crowdMap);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sim.MAP, sim.MAP, gl.RED, gl.UNSIGNED_BYTE, sim.density);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    unit(3, gl.TEXTURE_2D, motion.texture);

    // what the sun sees
    unit(0, gl.TEXTURE_2D, null);
    unit(1, gl.TEXTURE_2D, null);
    unit(5, gl.TEXTURE_2D, null);
    unit(6, gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    mark("far shadows");
    if (renew) throwShadows(farShade, sunFar, "tiny", everyone, carry);
    mark("near shadows");
    if (across) throwShadows(nearShade, sunNear, set.shadow, nearRuns, carry);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // what we see
    gl.bindFramebuffer(gl.FRAMEBUFFER, pic.fine);
    gl.viewport(0, 0, W, H);
    gl.clearBufferfv(gl.COLOR, 0, [243 / 255, 241 / 255, 236 / 255, 1]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    unit(0, gl.TEXTURE_2D, nearShade.t);
    unit(1, gl.TEXTURE_2D, farShade.t);
    unit(5, gl.TEXTURE_2D, nearShade.t);
    unit(6, gl.TEXTURE_2D, farShade.t);
    gl.bindSampler(5, raw);
    gl.bindSampler(6, raw);
    let u;
    mark("desk");
    if (s.mine) {
      unit(4, gl.TEXTURE_2D, wood);
      u = take(P.thing, view);
      gl.uniformMatrix4fv(u.carry, false, carry);
      gl.uniform1f(u.glass, 0);
      gl.bindVertexArray(desk.vao);
      gl.drawElements(gl.TRIANGLES, desk.count, desk.type, 0);
      unit(4, gl.TEXTURE_2D, pic.last);
      gl.uniform1f(u.glass, 1);
      gl.bindVertexArray(screen.vao);
      gl.drawElements(gl.TRIANGLES, screen.count, screen.type, 0);
    }
    unit(4, gl.TEXTURE_2D_ARRAY, skins);
    mark("people near");
    u = take(P.near, view);
    if (s.mine) one(u, ME, cast.length - 1, carry, "near", 0);
    gl.enable(gl.CULL_FACE);
    if (sim.you.seen > 0.02) one(u, YOU, sim.youKind, null, "near", 0);
    persons("near", runs[0], u, 0);
    mark("people mid");
    persons("mid", runs[1], take(P.mid, view), 0);
    mark("people far");
    persons("far", runs[2], take(P.far, view), 0);
    mark("people tiny");
    persons("tiny", runs[3], take(P.tiny, view));
    gl.disable(gl.CULL_FACE);
    mark("hair");
    persons("far", runs[2], take(P.farHair, view), 1);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, false); // the picture itself stays opaque
    u = take(P.nearHair, view);
    if (s.mine) one(u, ME, cast.length - 1, carry, "near", 1);
    persons("near", runs[0], u, 1);
    if (sim.you.seen > 0.02) one(u, YOU, sim.youKind, null, "near", 1);
    persons("mid", runs[1], take(P.midHair, view), 1);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, true);
    mark("umbrellas");
    if (s.brollies) umbrellas(P.brolly, view);
    mark("floor");
    u = take(P.floor, view);
    gl.uniform4f(u.spot, sim.dais.x, sim.dais.z, sim.spot.r, 0);
    gl.bindVertexArray(square.vao);
    gl.drawElements(gl.TRIANGLES, 6, square.type, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -4);
    mark("feet");
    if (s.away < set.feet) {
      take(P.blob, view);
      gl.bindVertexArray(blob.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      point(0);
      gl.drawElementsInstanced(gl.TRIANGLES, 6, blob.type, 0, N + 1);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // the lens
    mark("resolve");
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pic.fine);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pic.whole);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindVertexArray(empty);
    if (s.blur > 0.05) {
      sharpOnly(s);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pic.leftF);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST);
    const lens = (p, u) => {
      if (u.most) gl.uniform1f(u.most, (MOST * H) / 900);
      if (u.px) {
        const k =
          p === P.blur || p === P.fore
            ? [2 / W, 2 / H]
            : p === P.even
              ? [1 / pic.hw, 1 / pic.hh]
              : [1 / W, 1 / H];
        gl.uniform2f(u.px, ...k);
      }
    };
    const pass = (p, target, w, h) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, w, h);
      const u = take(p);
      lens(p, u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    unit(7, gl.TEXTURE_2D, pic.depth);
    unit(9, gl.TEXTURE_2D, pic.left);
    unit(8, gl.TEXTURE_2D, null);
    unit(10, gl.TEXTURE_2D, null);
    mark("blur");
    if (s.blur > 0.05) {
      unit(4, gl.TEXTURE_2D, pic.colour);
      pass(P.down, pic.downF, pic.hw, pic.hh);
      unit(4, gl.TEXTURE_2D, pic.down);
      pass(P.blur, pic.softF, pic.hw, pic.hh);
      pass(P.fore, pic.foreF, pic.hw, pic.hh);
      unit(4, gl.TEXTURE_2D, pic.soft);
      pass(P.even, pic.downF, pic.hw, pic.hh);
      unit(4, gl.TEXTURE_2D, pic.fore);
      pass(P.even, pic.fore2F, pic.hw, pic.hh);
    }
    unit(4, gl.TEXTURE_2D, pic.colour);
    unit(8, gl.TEXTURE_2D, pic.down);
    unit(10, gl.TEXTURE_2D, pic.fore2);
    mark("last");
    pass(P.last, null, W, H);
    mark(null);
    if (s.mirror) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pic.whole);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pic.lastF);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, pic.hw, pic.hh, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    }
  }
  /** Takes all that is out of focus out of the fine picture: in a few steps, by its distance, and for each part of a pixel on its own, so that edges stay fine. */
  function sharpOnly(s) {
    const u = take(P.away);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pic.fine);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    for (const side of [1, -1]) {
      gl.depthFunc(side > 0 ? gl.LESS : gl.GREATER); // first what lies further away, then what lies nearer
      for (let k = 0; k < WIDTHS.length; k++) {
        const share = 1 - (side * WIDTHS[k]) / s.blur;
        if (share <= 0) break;
        const far = s.focus / share,
          at = (s.far * (far - s.near)) / (far * (s.far - s.near));
        if (at <= 0 || at >= 1) break;
        gl.uniform1f(u.at, at);
        gl.uniform1f(u.keep, 1 - 1 / (WIDTHS.length - k));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
  }
  /** Waits until the browser has prepared every program, without holding anything up. */
  async function warm(pause) {
    const e = gl.getExtension("KHR_parallel_shader_compile");
    for (const p of Object.values(P)) {
      for (let k = 0; e && k < 400 && !gl.getProgramParameter(p.p, e.COMPLETION_STATUS_KHR); k++)
        await new Promise((r) => setTimeout(r, 15));
      p.ready();
      await pause();
    }
  }
  /** The first use of a program takes the graphics card a long moment. This draws a picture with one new program only, and says whether there are more to come. */
  const known = new Set();
  function rehearse(s) {
    let first = null,
      more = false;
    const names = ["drawElements", "drawElementsInstanced", "drawArrays"];
    for (const name of names) {
      const real = gl[name];
      gl[name] = (...a) => {
        if (known.has(using)) return;
        if (first && first !== using) {
          more = true;
          return;
        }
        first = using;
        real.apply(gl, a);
      };
    }
    try {
      draw(s);
    } finally {
      for (const name of names) delete gl[name];
    }
    if (first) known.add(first);
    return more;
  }
  /** Resolves when the graphics card has finished what it was given so far. */
  function rested() {
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return new Promise((done) => {
      const look = () => {
        if (gl.clientWaitSync(mark, 0, 0) === gl.TIMEOUT_EXPIRED) return setTimeout(look, 12);
        gl.deleteSync(mark);
        done();
      };
      setTimeout(look);
    });
  }
  const MOST = 13; // the widest blur, in half-size pixels at 900 lines

  function skin(k, bitmap) {
    unit(4, gl.TEXTURE_2D_ARRAY, skins);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      k,
      set.skin,
      set.skin,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bitmap,
    );
  }
  function woods(bitmap) {
    unit(4, gl.TEXTURE_2D, wood);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (wide) gl.texParameterf(gl.TEXTURE_2D, wide.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  function ready() {
    unit(4, gl.TEXTURE_2D_ARRAY, skins);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  return out;
}

const RIBS = 8,
  BETWEEN = 4,
  RINGS = 6;
function brollyShape() {
  const v = [];
  for (let r = 0; r <= RINGS; r++)
    for (let a = 0; a <= RIBS * BETWEEN; a++)
      v.push((a / (RIBS * BETWEEN)) * TAU, r / RINGS, Math.sin(((a % BETWEEN) / BETWEEN) * Math.PI), 0);
  for (const y of [-0.24, 1.05]) for (let a = 0; a <= 5; a++) v.push((a / 5) * TAU, y, 0, 1);
  return new Float32Array(v);
}
function brollyIndex() {
  const n = RIBS * BETWEEN + 1,
    i = [];
  for (let r = 0; r < RINGS; r++)
    for (let a = 0; a < n - 1; a++) {
      const p = r * n + a;
      if (r) i.push(p, p + 1, p + n);
      i.push(p + 1, p + n + 1, p + n);
    }
  const s = n * (RINGS + 1);
  for (let a = 0; a < 5; a++) i.push(s + a, s + a + 1, s + a + 6, s + a + 1, s + a + 7, s + a + 6);
  return new Uint16Array(i);
}
