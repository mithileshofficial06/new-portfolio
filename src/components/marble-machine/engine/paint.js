// Draws one moment of the film: a finished picture, or two that follow each other, one going over into the other.

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

const MOMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D one, two; // a picture and the one after it
uniform vec2 size;   // width and height of a picture
uniform vec4 view;   // the part of the picture that is on the screen: left, top, width, height
uniform vec2 canvas;
uniform float part;  // how much of the second picture
uniform float zoom;  // points of the screen for one of the picture
uniform vec3 paper;
uniform vec2 fade;   // how much of the upper and of the lower edge goes over into the paper
out vec4 color;

/** Noise that is even everywhere, so that it cannot be seen as such. */
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

/**
 * What lies outside of the picture, and the edges when the section comes and goes, are paper. Where the upper or the lower
 * edge of the picture is on the screen, it fades already inside of it, so that nothing is cut off there.
 */
vec4 finish(vec3 c, vec2 uv, vec2 p) {
  float x = max(-p.x, p.x - size.x), top = view.y < -1. ? 90. : 0., low = view.y + view.w > size.y + 1. ? 30. : 0.;
  float out_ = max(smoothstep(0., 60., x), max(smoothstep(-top, 60. - top, -p.y), smoothstep(-low, 60. - low, p.y - size.y)));
  float gone = max(out_, max(fade.x * (1. - smoothstep(.0, .35, uv.y)), fade.y * smoothstep(.65, 1., uv.y)));
  return vec4(mix(c, paper, gone) + (grain(gl_FragCoord.xy + 17.) - .5) / 255., 1.);
}

vec3 look(sampler2D s, vec2 p) { return texture(s, clamp(p, vec2(.5), size - .5) / size).rgb; }

/** The same as look(), with clean edges when the picture is drawn larger or smaller than it is. */
vec3 fine(sampler2D s, vec2 p) {
  if (abs(zoom - 1.) < .003) return look(s, p);
  vec2 c = floor(p - .5) + .5, f = p - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w = w1 + w2, m = c + w2 / w, l = c - 1., h = c + 2.;
  vec4 r = vec4(look(s, vec2(m.x, l.y)), 1.) * (w.x * w0.y)
    + vec4(look(s, vec2(l.x, m.y)), 1.) * (w0.x * w.y)
    + vec4(look(s, m), 1.) * (w.x * w.y)
    + vec4(look(s, vec2(h.x, m.y)), 1.) * (w3.x * w.y)
    + vec4(look(s, vec2(m.x, h.y)), 1.) * (w.x * w3.y);
  return clamp(r.rgb / r.a, 0., 1.);
}

/** A point close to this one, from both pictures, from each as often as it counts. */
vec3 beside(vec2 a, vec2 b, float share, vec2 o, float n) {
  return fract(n * .618034) < share ? look(one, a + o) : look(two, b + o);
}

/** Adds up points around this one, as far as their colour is nearly c. */
vec4 around(vec2 a, vec2 b, float share, vec3 c, mat2 turn, int first, int count, float radius, vec2 limit) {
  vec4 sum = vec4(0.);
  for (int k = 0; k < count; k++) {
    float n = float(first + k) + .5, w = n * 2.3999632;
    vec3 v = beside(a, b, share, turn * (vec2(cos(w), sin(w)) * radius * sqrt((float(k) + .5) / float(count))), n), d = abs(v - c);
    sum += vec4(v, 1.) * clamp(limit.x - max(d.r, max(d.g, d.b)) * limit.y, 0., 1.);
  }
  return sum;
}

/**
 * The film has steps in its soft shadows: only one shade of 255 each, but in blocks, and they swim when something moves.
 * So every point becomes the mean of those around it that have nearly the same colour: far around on an even wall, and
 * close by where a shadow ends, or its soft edge would become a hard one. Whatever can be seen stays.
 */
vec3 even(vec2 a, vec2 b, float share, vec3 c, mat2 turn) {
  vec4 here = vec4(c, 1.), s = here + around(a, b, share, c, turn, 0, CLOSE, 3., vec2(3., 100.));
  vec3 m = s.rgb / s.a;
  vec4 small = here + around(a, b, share, m, turn, CLOSE, SMALL, 8., vec2(2., 170.));
  vec4 wide = around(a, b, share, m, turn, CLOSE + SMALL, WIDE, 34., vec2(2., 170.));
  float k = smoothstep(.6, .96, wide.a / float(WIDE));
  wide += small;
  return mix(small.rgb / small.a, wide.rgb / wide.a, k);
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x, canvas.y - gl_FragCoord.y) / canvas, p = view.xy + uv * view.zw;
  float t = grain(gl_FragCoord.xy) * 6.2831853;
  vec3 c = fine(one, p);
  if (part > 0.) c = mix(c, fine(two, p), part);
  color = finish(even(p, p, 1. - part, c, mat2(cos(t), sin(t), -sin(t), cos(t))), uv, p);
}`;

/** Compiles all of them without making the page wait, and says what is wrong if something is. */
async function build(gl, codes, pause) {
  const quiet = gl.getExtension("KHR_parallel_shader_compile");
  const all = codes.map((code) => {
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, code],
    ].map(([kind, text]) => {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(program, s);
      return s;
    });
    gl.linkProgram(program);
    return { program, shaders };
  });
  const programs = [];
  for (const { program, shaders } of all) {
    while (quiet && !gl.getProgramParameter(program, quiet.COMPLETION_STATUS_KHR)) await pause();
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(program));
    const spots = {},
      n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(program, i);
      spots[name] = gl.getUniformLocation(program, name);
    }
    programs.push({ program, spots });
  }
  return programs;
}

/** paper: the colour of the page, red, green and blue from 0 to 1. light: for phones, with less work for each point. */
export async function makePainter(gl, { width, height }, { paper, light }, pause) {
  const rings = light ? { CLOSE: 3, SMALL: 5, WIDE: 4 } : { CLOSE: 5, SMALL: 8, WIDE: 9 };
  const [moment] = await build(gl, [MOMENT.replaceAll(/CLOSE|SMALL|WIDE/g, (name) => rings[name])], pause);
  gl.bindVertexArray(gl.createVertexArray());
  gl.disable(gl.BLEND);
  gl.disable(gl.DITHER);

  /** one, two: a picture and the one after it, or null when there is only one. part: how much of the second. view: see frame() in film.js. */
  return function paint({ one, two, part, view, fade }) {
    const { width: W, height: H } = gl.canvas,
      { program, spots } = moment;
    gl.viewport(0, 0, W, H);
    gl.useProgram(program);
    [one, two ?? one].forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(spots[i ? "two" : "one"], i);
    });
    gl.uniform2f(spots.size, width, height);
    gl.uniform4f(spots.view, ...view);
    gl.uniform2f(spots.canvas, W, H);
    gl.uniform1f(spots.part, two ? part : 0);
    gl.uniform1f(spots.zoom, W / view[2]);
    gl.uniform3f(spots.paper, ...paper);
    gl.uniform2f(spots.fade, ...fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  };
}
