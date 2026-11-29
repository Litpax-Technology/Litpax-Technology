import { useEffect, useRef } from 'react';

// Brings the still hero photo (an Indian street on a rainy night, e-rickshaws and an
// e-scooter on charge behind an empty concrete block) to life with a WebGL shader:
//   · rain falling in three depths, lit by the street lights behind it
//   · rings spreading in the puddles and the wet road's reflections wobbling
//   · shop lights and neon softly flickering, charging LEDs pulsing
//   · now and then a vehicle's headlight sweeps past, mirrored in the wet road
// The concrete block stays still (the pack stands on it). Plain WebGL 1, no libraries;
// without WebGL the <img> underneath shows. Positions are in image UV (y from the top)
// of rain-night.jpg (1312 × 816).

const VERT = `
attribute vec2 p;
varying vec2 vUv;
void main(){ vUv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tex;
uniform float t;
uniform float aspect;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}

// one layer of falling rain streaks
float rain(vec2 uv, float cols, float speed, float len, float seed){
  vec2 q = vec2(uv.x * aspect * cols + uv.y * cols * .09, uv.y);     // slight slant
  float c = floor(q.x);
  float r = hash(vec2(c, seed));
  if (r > .55) return 0.;                                              // keep it sparse
  float x = fract(q.x) - .5 - (r - .25) * .5;
  float seg = fract(uv.y * (1.4 + r) - t * speed * (.75 + r * .5) - r * 9.);
  float body = smoothstep(len, 0., seg) * smoothstep(0., .012, seg);
  return body * smoothstep(.09, 0., abs(x));
}

// expanding rings in the puddles (cells squashed for perspective)
vec2 ripples(vec2 uv, float k, float seed){
  vec2 q = vec2(uv.x * aspect, uv.y) * vec2(k, k * 2.6);
  vec2 id = floor(q), f = fract(q) - .5;
  float r = hash(id + seed);
  float ph = fract(t * (.55 + r * .5) + r * 7.);
  vec2 o = (vec2(hash(id + 3.1), hash(id + 7.7)) - .5) * .5;
  vec2 d = (f - o) * vec2(1., 1.);
  float dist = length(d);
  float ring = smoothstep(.035, 0., abs(dist - ph * .45)) * (1. - ph) * step(.35, r);
  return dist > 0. ? normalize(d) * ring : vec2(0.);
}

void main(){
  vec2 uv = vUv;

  // ---- wet road: puddle rings + wobbling reflections (never the block) ----
  float road = smoothstep(.565, .62, uv.y);
  vec2 bd = (uv - vec2(.493, .72)) / vec2(.115, .2);
  float block = 1. - smoothstep(.9, 1.15, max(abs(bd.x), abs(bd.y)));
  road *= 1. - block;
  float nearRoad = smoothstep(.56, 1., uv.y);
  vec2 rp = ripples(uv, 22., 1.) + ripples(uv + .37, 34., 2.) * .7;
  uv += rp * road * (.004 + .004 * nearRoad);
  uv.x += (noise(vec2(uv.y * 90., t * 1.3)) - .5) * .004 * road;
  uv.y += (noise(vec2(uv.x * 40., t * 1.1 + 5.)) - .5) * .002 * road;

  vec3 col = texture2D(tex, uv).rgb;
  // the photo has a hard seam at y ≈ .24 (Gemini): soften it with a vertical blur there
  float seam = 1. - smoothstep(.0, .055, abs(vUv.y - .242));
  if (seam > 0.) {
    vec3 acc = vec3(0.);
    for (int k = -6; k <= 6; k++) acc += texture2D(tex, uv + vec2(0., float(k) * .009)).rgb;
    col = mix(col, acc / 13., seam);
  }
  float lum = dot(col, vec3(.299, .587, .114));

  // ---- hide the seam in the sky band: darker, calmer top ----
  col *= mix(.2, 1., smoothstep(.12, .42, vUv.y));

  // ---- lights flicker softly; ripple rings catch light ----
  float bright = smoothstep(.45, .85, lum);
  float fl = noise(vec2(floor(vUv.x * 28.), floor(vUv.y * 14.)) + t * 2.2);
  col *= 1. + bright * (fl - .5) * .16;
  col += vec3(1., .85, .6) * length(rp) * road * .22 * (.3 + lum * 2.);

  // ---- charging LEDs on the vehicles pulse ----
  vec2 leds[5];
  leds[0] = vec2(.524, .392); leds[1] = vec2(.488, .474); leds[2] = vec2(.547, .499); leds[3] = vec2(.617, .468); leds[4] = vec2(.524, .413);
  for (int i = 0; i < 5; i++) {
    float d = length((vUv - leds[i]) * vec2(aspect, 1.));
    float pulse = .5 + .5 * sin(t * 2.4 + float(i) * 1.7);
    vec3 c = i == 4 ? vec3(1., .62, .15) : vec3(.35, 1., .55);
    col += c * exp(-d * 120.) * (.25 + .55 * pulse);
    // and their streaks in the wet road below
    float rd = length((vUv - vec2(leds[i].x, leds[i].y + .17 + float(i) * .01)) * vec2(aspect * 3.2, .55));
    col += c * exp(-rd * 26.) * .12 * pulse * road;
  }

  // ---- a headlight passing by every ~12 s, mirrored in the road ----
  float ph = fract(t / 12.);
  if (ph < .3) {
    float x = mix(-.25, 1.25, ph / .3);
    float fade = sin(ph / .3 * 3.14159);
    float beam = exp(-pow((vUv.x - x) * 5.5, 2.)) * smoothstep(.36, .46, vUv.y) * (1. - smoothstep(.54, .6, vUv.y));
    float refl = exp(-pow((vUv.x - x) * 9., 2.)) * road * smoothstep(1., .62, vUv.y);
    col += vec3(1., .9, .72) * (beam * .32 + refl * .2) * fade;
  }

  // ---- rain in three depths, brighter where it crosses the lights ----
  float rn = rain(vUv, 70., 1.9, .09, 1.) * .55 + rain(vUv, 130., 1.45, .06, 2.) * .34 + rain(vUv, 220., 1.05, .04, 3.) * .2;
  col += vec3(.86, .9, .95) * rn * (.35 + lum * 1.8);

  // ---- grade: a touch of contrast, warm highlights ----
  col = (col - .5) * 1.05 + .5;
  gl_FragColor = vec4(col, 1.);
}`;

export default function RainPlate({ src }) {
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

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let raf = 0, ready = false, dead = false, aspect = 1.6;
    const t0 = performance.now();
    const size = () => {
      const dpr = Math.min(1.5, devicePixelRatio || 1);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    };
    const draw = (now) => {
      gl.uniform1f(uT, reduce ? 3 : (now - t0) / 1000);
      gl.uniform1f(uA, aspect);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const hero = canvas.closest('.st-hero');
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (!ready || document.hidden) return;
      if (hero && parseFloat(hero.style.opacity || '1') < 0.01) return;   // only while the hero shows
      draw(now);
    };

    const img = new Image();
    img.onload = () => {
      if (dead) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      size(); ready = true; draw(performance.now());
      canvas.classList.add('is-ready');
      if (!reduce) raf = requestAnimationFrame(loop);
    };
    img.src = src;
    const ro = new ResizeObserver(() => { size(); if (ready) draw(performance.now()); });
    ro.observe(canvas);

    return () => {
      dead = true; cancelAnimationFrame(raf); ro.disconnect();
      gl.deleteTexture(texture); gl.deleteBuffer(buf); gl.deleteProgram(prog);
    };
  }, [src]);

  return <canvas className="st-live" ref={ref} aria-hidden="true" />;
}
