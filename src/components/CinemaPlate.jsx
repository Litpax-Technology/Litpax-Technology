import { useEffect, useRef } from 'react';

// The dealer band's cinematic key visual (dealer-cinematic.jpg, 1376 × 768): the Litpax pack
// floating over a wet black floor, gold light trails curling round it, an e-rickshaw and an
// e-scooter in the haze. A WebGL shader brings it to life:
//   · the pack floats gently up and down; its reflection moves the other way
//   · a pulse of light runs round the gold trails, orbiting the pack
//   · sparks rise from the pack, haze drifts, the wet floor's reflection ripples
// The photo is cover-fitted into whatever box the canvas has (pack kept in view).
// Without WebGL, the CSS background photo underneath shows instead.

const VERT = `
attribute vec2 p;
varying vec2 vUv;
void main(){ vUv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tex;
uniform float t;
uniform float aspect;      // canvas w / h
uniform float focusX;      // which part of the photo to keep in view when cropping sideways

const float IMG = 1376. / 768.;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0., a = .5; for (int k = 0; k < 4; k++) { v += a * noise(p); p *= 2.07; a *= .5; } return v; }
float box(vec2 uv, vec2 a, vec2 b, float f){
  vec2 m = smoothstep(a - f, a + f, uv) * (1. - smoothstep(b - f, b + f, uv));
  return m.x * m.y;
}

void main(){
  // cover-fit the photo into the canvas
  vec2 uv = vUv;
  if (aspect > IMG) uv.y = (uv.y - .5) * IMG / aspect + .5;
  else uv.x = (uv.x - .5) * aspect / IMG + focusX;
  vec2 base = uv;

  // ---- the pack floats; its reflection moves the other way ----
  float lift = sin(t * 1.15) * .007;
  float pack = box(uv, vec2(.405, .2), vec2(.645, .705), .03);
  float refl = box(uv, vec2(.405, .74), vec2(.645, 1.), .03);
  uv.y += lift * pack;
  uv.y -= lift * refl;

  // ---- the wet floor's reflections ripple ----
  float floorM = smoothstep(.72, .8, base.y);
  uv.x += (noise(vec2(base.y * 70., t * 1.2)) - .5) * .006 * floorM;

  vec3 col = texture2D(tex, uv).rgb;
  float lum = dot(col, vec3(.299, .587, .114));

  // ---- a pulse of light running round the gold trails ----
  float gold = smoothstep(.12, .32, col.r - col.b) * smoothstep(.25, .6, lum) * (1. - box(base, vec2(.415, .36), vec2(.64, .69), .02));
  vec2 c = (base - vec2(.52, .47)) * vec2(IMG, 1.);
  float th = atan(c.y, c.x);
  float pulse = pow(.5 + .5 * sin(th - t * 2.3), 10.) + .6 * pow(.5 + .5 * sin(th + 3.1 - t * 2.3), 14.);
  col += vec3(1., .78, .4) * gold * (pulse * 1.3 + .12 * sin(t * 3.) + .12);

  // ---- haze drifting through the light ----
  float haze = fbm(vec2(base.x * 3. * IMG, base.y * 5.) + vec2(t * .05, -t * .02));
  col += vec3(.55, .62, .6) * smoothstep(.45, .85, haze) * (1. - smoothstep(.3, .75, base.y)) * .09;

  // ---- sparks rising above the pack ----
  float sp = 0.;
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    vec2 q = vec2(base.x * IMG * (18. + fl * 9.), base.y * (10. + fl * 5.) + t * (.35 + fl * .12));
    vec2 id = floor(q), f = fract(q) - .5;
    float r = hash(id + fl * 13.);
    if (r > .82) {
      vec2 o = (vec2(hash(id + 1.3), hash(id + 7.1)) - .5) * .7;
      o.x += sin(t * 1.5 + r * 20.) * .15;
      float d = length(f - o);
      sp += exp(-d * d * (900. - fl * 250.)) * (.6 + .4 * sin(t * 6. + r * 40.));
    }
  }
  float spZone = exp(-pow((base.x - .55) * IMG * 2.4, 2.)) * smoothstep(.62, .2, base.y) * smoothstep(.0, .12, base.y);
  col += vec3(1., .72, .35) * sp * spZone * 1.4;

  // ---- the spotlight breathes a little ----
  col *= 1. + .03 * sin(t * .9);
  gl_FragColor = vec4(col, 1.);
}`;

export default function CinemaPlate({ src, focusX = 0.55, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) return undefined;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sh = (type, code) => {
      const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return undefined; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uT = gl.getUniformLocation(prog, 't');
    const uA = gl.getUniformLocation(prog, 'aspect');
    const uF = gl.getUniformLocation(prog, 'focusX');

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let raf = 0, ready = false, dead = false, onScreen = false, aspect = 1.8;
    const t0 = performance.now();
    const size = () => {
      const dpr = Math.min(1.75, devicePixelRatio || 1);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    };
    const draw = (now) => {
      gl.uniform1f(uT, reduce ? 2 : (now - t0) / 1000);
      gl.uniform1f(uA, aspect);
      gl.uniform1f(uF, focusX);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const loop = (now) => {
      if (!onScreen || dead) return;
      raf = requestAnimationFrame(loop);
      const layer = canvas.closest('.st-hero');
      if (layer && parseFloat(layer.style.opacity || '1') < 0.01) return;   // hero faded out
      if (ready && !document.hidden) draw(now);
    };
    // only run while the band is on screen
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (onScreen && !reduce) raf = requestAnimationFrame(loop);
    });
    io.observe(canvas);

    const img = new Image();
    img.onload = () => {
      if (dead) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      size(); ready = true; draw(performance.now());
      canvas.classList.add('is-ready');
    };
    img.src = src;
    const ro = new ResizeObserver(() => { size(); if (ready) draw(performance.now()); });
    ro.observe(canvas);

    return () => {
      dead = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
      gl.deleteTexture(texture); gl.deleteBuffer(buf); gl.deleteProgram(prog);
    };
  }, [src, focusX]);

  return <canvas className={`cine-plate ${className}`} ref={ref} aria-hidden="true" />;
}
