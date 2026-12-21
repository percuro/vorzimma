import { ALL, angleOf, baseOf, bell, CAMERA, centreOf, dice, growth, LEVEL_COLOURS, matrix, radiusOf, shareOf, tightness, type Filter, type Space, type View } from './space';

/** Draws the galaxy with the graphics chip: haze, dust and the halos add their light, the stars cover. */

// What is far in front or behind the middle grows soft and pale, as behind a lens
const VERTEX = `attribute vec3 p; attribute vec3 c; attribute vec2 s; attribute vec4 t;
uniform mat3 R; uniform vec2 O, V; uniform vec3 F; uniform float K, D, Z, C, P, T, B; uniform mediump float M;
varying vec4 col; varying float lv; varying float px; varying float bl;
void main(){
 vec3 v = R * p; float q = ${CAMERA.toFixed(1)} / (${CAMERA.toFixed(1)} - v.z); vec2 e = O + v.xy * q * K;
 gl_Position = vec4(e.x / V.x * 2. - 1., 1. - e.y / V.y * 2., 0., 1.);
 float coc = (smoothstep(.22, 1., v.z) + .7 * smoothstep(.35, 1.05, -v.z)) * B; if (t.w < -.5) coc = 0.; bl = coc;
 float on = step(t.x, C), near = clamp(.66 + (q - .8) * .9, .5, 1.1); lv = t.z; float a = s.y, r = s.x;
 if (M < 1.5) {
  bool f = (F.x < 0. || F.x == t.y) && (F.y < 0. || F.y == t.z) && (F.z < 0. || F.z == t.w);
  float young = P * max(0., 1. - (C - t.x) * 30.); r *= Z * q * (1. + young * .7) * (1. + coc * 1.5);
  a = on * (f ? 1. : (M < .5 ? 0. : .13)); near = mix(near, 1.1, young);
  if (M < .5) { r *= 9.; a *= (.66 + .3 * young + .1 * sin(T * 1.7 + p.x * 90.)) * (.12 + .88 * abs(R[2][2])) * (1. - .62 * coc); }
  else { r *= t.z > 4.5 ? 5.6 : 1.3; a *= 1. - .5 * coc; }
 }
 else if (M < 2.5) { r *= q * min(Z, 2.6) * (1. + coc * 4.2); a *= mix(.16, 1., on) / (1. + coc * 5.); }
 else { r *= K * q * (1. + coc * .5); a *= mix(.2, 1., on) / pow(max(Z, 1.), 1.5); near = 1.; }
 px = r * D; gl_PointSize = clamp(r * 2. * D, 1., 900.); col = vec4(c * near, a); if (a < .004) gl_Position = vec4(9.);
}`;
const FRAGMENT = `precision mediump float; uniform mediump float M;
varying vec4 col; varying float lv; varying float px; varying float bl;
void main(){
 vec2 d = gl_PointCoord * 2. - 1.; float r = length(d), a, e = 1. - smoothstep(.72, 1., r);
 if (M < .5) { a = (exp(-r * r * 26.) * .85 + exp(-r * r * 6.) * .2) * e; gl_FragColor = vec4(col.rgb * a * col.a, 0.); }
 else if (M < 1.5) {
  float b = lv > 4.5 ? .23 : 1., w = 1.6 / px + bl * .5 * b; a = 1. - smoothstep(b - w, b, r); float hot = 1. - smoothstep(0., b * .8, r);
  if (lv > 4.5) { float k = max(0., 1. - r); a = max(a, k * k * .95 * exp(-pow(min(abs(d.x), abs(d.y)) * 30., 2.))); }
  vec3 k = mix(col.rgb, vec3(1., .98, .95), hot * .8 * (1. - bl * .6)); a *= col.a; gl_FragColor = vec4(k * a, a);
 }
 else { a = M < 2.5 ? 1. - smoothstep(.3, 1., r) : exp(-r * r * 4.) * (1. - smoothstep(.6, 1., r)); gl_FragColor = vec4(col.rgb * a * col.a, 0.); }
}`;

const UNIFORMS = ['R', 'O', 'V', 'F', 'K', 'D', 'Z', 'C', 'M', 'P', 'T', 'B'] as const;
// A point: place, colour, size and light, then when, sport, intensity and year
const LAYOUT = [['p', 3], ['c', 3], ['s', 2], ['t', 4]] as const;
const NUMBERS = 12;
const [HALO, STAR, DUST, HAZE] = [0, 1, 2, 3];

const colour = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Everything that shines, as numbers for the chip: haze, dust, stars. */
function pointsOf(space: Space): Float32Array[] {
  const roll = dice(7);
  const tight = tightness(space);
  const [haze, dust, stars]: number[][] = [[], [], []];
  const first = new Date(space.start).getUTCFullYear();
  const arm = (share: number, wide: number) => {
    const angle = angleOf(space.start + share * (space.end - space.start)) + bell(roll) * 0.03;
    const radius = radiusOf(share) + bell(roll) * wide * tight;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  };
  const ball = () => {
    const height = roll() * 2 - 1;
    const angle = roll() * 2 * Math.PI;
    const wide = Math.sqrt(1 - height * height);
    return [Math.cos(angle) * wide, Math.sin(angle) * wide, height];
  };
  for (const star of space.stars) {
    stars.push(star.x, star.y, star.z, ...colour(LEVEL_COLOURS[star.level]), star.size, 1, shareOf(space, star.at), star.sport, star.level, star.year - first);
  }
  for (let i = 0; i < 15_000; i += 1) {
    const share = roll() ** 0.62;
    const light = 0.5 + roll() * 0.5;
    const [x, y] = arm(share, 0.052);
    dust.push(x, y, bell(roll) * (0.03 + 0.1 * Math.exp(-share * 3.5)), light, light * (0.8 - 0.06 * (1 - share)), light * (0.5 + 0.3 * share), roll() < 0.05 ? 1.1 : 0.62, 0.1 + roll() * 0.34, share, 0, 0, 0);
  }
  for (let i = 0; i < 3200; i += 1) {
    const radius = roll() ** 2.1 * 0.36;
    const [x, y, z] = ball();
    dust.push(x * radius, y * radius, z * radius * 0.62, 1, 0.84, 0.64, 0.7, 0.12 + roll() * 0.4, 0, 0, 0, 0);
  }
  // Far behind everything, never out of focus (the last number)
  for (let i = 0; i < 1100; i += 1) {
    const light = 0.5 + roll() * 0.5;
    dust.push(...ball().map((value) => value * 2.5), light, light * 0.95, light * 0.88, 0.7, 0.15 + roll() * 0.4, 0, 0, 0, -1);
  }
  // Embers, gold inside, a last cool breath outside; some float above and below the disc
  for (let i = 0; i < 420; i += 1) {
    const share = roll() ** 0.85;
    const [x, y] = arm(share, 0.035);
    const chance = roll();
    const ember = share < 0.4 ? [1, 0.62, 0.28] : chance < 0.5 ? [0.95, 0.36, 0.14] : chance < 0.8 ? [0.72, 0.3, 0.2] : [0.36, 0.4, 0.62];
    haze.push(x, y, bell(roll) * 0.02, ...ember, 0.05 + roll() * 0.09, 0.06, share, 0, 0, 0);
  }
  for (let i = 0; i < 70; i += 1) {
    const share = 0.15 + roll() * 0.85;
    const [x, y] = arm(share, 0.08);
    haze.push(x, y, bell(roll) * 0.22, 1, 0.36 + roll() * 0.3, 0.12, 0.018 + roll() * 0.035, 0.13 + roll() * 0.14, share, 0, 0, 0);
  }
  for (const middle of [[1, 0.74, 0.4, 0.46, 0.4], [1, 0.86, 0.62, 0.18, 0.62], [0.8, 0.32, 0.14, 1.05, 0.15]]) haze.push(0, 0, 0, ...middle, 0, 0, 0, 0);
  return [haze, dust, stars].map((numbers) => new Float32Array(numbers));
}

export interface Moment {
  view: View;
  filter?: Filter;
  /** Later ones are not there yet */
  until?: number;
  /** Seconds, for the twinkling */
  time?: number;
  playing?: boolean;
}

export interface Painter {
  paint: (moment: Moment) => void;
  dispose: () => void;
}

/** Null: this device draws nothing with WebGL. */
export function createPainter(canvas: HTMLCanvasElement, space: Space, options: WebGLContextAttributes = {}): Painter | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, ...options });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  const sets = pointsOf(space).map((numbers) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
    return { buffer, count: numbers.length / NUMBERS };
  });
  const [haze, dust, stars] = sets;
  const first = new Date(space.start).getUTCFullYear();
  gl.enable(gl.BLEND);
  gl.clearColor(0.0235, 0.0157, 0.0118, 1);

  const layer = ({ buffer, count }: (typeof sets)[number], mode: number, zoom: number) => {
    gl.blendFunc(gl.ONE, mode === STAR ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
    gl.uniform1f(at.M, mode);
    gl.uniform1f(at.Z, zoom);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    for (const [name, size] of LAYOUT) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, NUMBERS * 4, offset);
      offset += size * 4;
    }
    gl.drawArrays(gl.POINTS, 0, count);
  };

  return {
    paint({ view, filter = ALL, until = space.end, time = 0, playing = false }) {
      const m = matrix(view.turn);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // Column by column
      gl.uniformMatrix3fv(at.R, false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
      gl.uniform2f(at.O, ...centreOf(view));
      gl.uniform2f(at.V, view.width, view.height);
      gl.uniform1f(at.K, baseOf(view) * view.zoom);
      gl.uniform1f(at.D, canvas.width / view.width);
      gl.uniform1f(at.C, shareOf(space, until) + 1e-6);
      gl.uniform1f(at.P, playing ? 1 : 0);
      gl.uniform1f(at.T, time);
      gl.uniform1f(at.B, 1 / Math.max(1, view.zoom) ** 1.6);
      gl.uniform3f(at.F, filter.sport, filter.level, filter.year ? filter.year - first : -1);
      layer(haze, HAZE, view.zoom);
      layer(dust, DUST, growth(view));
      layer(stars, HALO, growth(view));
      layer(stars, STAR, growth(view));
    },
    dispose() {
      sets.forEach(({ buffer }) => gl.deleteBuffer(buffer));
      gl.deleteProgram(program);
    },
  };
}

let drawable: boolean | undefined;
/** Whether this device draws with WebGL at all; asked once. */
export function canDraw(): boolean {
  if (drawable !== undefined) return drawable;
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl');
  drawable = gl !== null;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return drawable;
}
