// The few things needed from WebGL2, without a library.
export function program(gl, name, vs, fs, defines = {}) {
  const head = `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DShadow;\nprecision highp sampler2DArray;\n${Object.entries(
    defines,
  )
    .map(([k, v]) => `#define ${k} ${v}\n`)
    .join("")}`;
  const p = gl.createProgram();
  const made = [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ].map(([type, text]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, head + text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  const out = { p, name, u: null };
  /** Asks for the result only when it is needed, so that the browser can prepare several at once. */
  out.ready = () => {
    if (out.u) return out;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const why = made.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p);
      throw new Error(`${name}: ${why}`);
    }
    out.u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const { name: u } = gl.getActiveUniform(p, i);
      out.u[u.replace("[0]", "")] = gl.getUniformLocation(p, u);
    }
    return out;
  };
  return out;
}

export function texture(gl, target, set) {
  const t = gl.createTexture();
  gl.bindTexture(target, t);
  for (const [k, v] of Object.entries(set)) gl.texParameteri(target, gl[k], gl[v]);
  return t;
}

/** Asks up to three times: a phone on a train loses a file now and then. */
async function get(url, tries = 3) {
  for (let k = 1; ; k++) {
    try {
      const answer = await fetch(url);
      if (answer.ok) return answer;
      throw new Error(`${url}: ${answer.status}`);
    } catch (e) {
      if (k === tries) throw e;
      await new Promise((r) => setTimeout(r, 300 * k));
    }
  }
}

/** One of our own files: a JSON header and plain arrays, zipped. pause: waits for a calm moment between two pieces of work. */
export async function unpack(url, pause) {
  const answer = await get(url);
  let data = await answer.arrayBuffer();
  const [a, b] = new Uint8Array(data, 0, 2);
  // some servers unzip it on the way, some do not
  if (a === 0x1f && b === 0x8b)
    data = await new Response(
      new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();
  const size = new DataView(data).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
  const arrays = {};
  let since = performance.now();
  for (const [name, { type, shape, at, fold }] of Object.entries(head.arrays)) {
    if (performance.now() - since > 7) {
      await pause();
      since = performance.now();
    }
    const Kind = globalThis[`${type}Array`],
      many = shape.reduce((x, y) => x * y, 1);
    arrays[name] = fold
      ? unfold(new Uint8Array(data, 4 + size + at), Kind, shape[0], many, fold)
      : new Kind(data, 4 + size + at, many);
  }
  return { meta: head.meta, arrays };
}

/** Whole numbers are kept as differences from row to row, byte by byte, because that zips well. What does not fit into them starts over, here as in the script that made the file. */
function unfold(b, Kind, rows, many, mul) {
  const wide = many / rows,
    two = Kind.BYTES_PER_ELEMENT === 2,
    out = new Kind(many);
  for (let c = 0; c < wide; c++) {
    const low = c * rows,
      high = low + many;
    for (let r = 0, i = c, v = 0; r < rows; r++, i += wide) {
      const z = two ? b[low + r] | (b[high + r] << 8) : b[low + r];
      v = (v + ((z >>> 1) ^ -(z & 1))) | 0;
      out[i] = Math.imul(v, mul);
    }
  }
  return out;
}

export async function picture(url) {
  const answer = await get(url);
  return createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

/** A buffer per attribute; `list` is [place, array, size, type, normalised, whole number]. */
export function mesh(gl, list, index) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const [place, array, size, type, norm = false, whole = false] of list) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(place);
    if (whole) gl.vertexAttribIPointer(place, size, type, 0, 0);
    else gl.vertexAttribPointer(place, size, type, norm, 0, 0);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  return {
    vao,
    count: index.length,
    type: index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    wide: index.BYTES_PER_ELEMENT,
  };
}
