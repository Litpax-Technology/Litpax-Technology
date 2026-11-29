import { useEffect, useRef } from 'react';

// Brings the still hero photo (solar farm at a misty sunrise) to life with a small
// WebGL shader, the way the old lake plate had moving water:
//   · grass sways in a soft breeze (stronger in the foreground, gusts roll across)
//   · morning mist flows slowly over the field and between the panels
//   · heat shimmer and a breathing glow around the low sun
// The stone slab in the middle stays perfectly still (the pack stands on it).
// Plain WebGL 1, no libraries. If WebGL is missing, the <img> underneath shows.
// All positions below are in image UV (0..1, y from the top) of solar-dawn.jpg.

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
float fbm(vec2 p){
  float v = 0., a = .5;
  for (int k = 0; k < 5; k++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; }
  return v;
}

void main(){
  vec2 uv = vUv;

  // ---- grass: sways in the breeze (only below the panels, never the slab) ----
  float grass = smoothstep(.62, .74, uv.y);
  vec2 slabC = vec2(.497, .735);
  vec2 sd = (uv - slabC) / vec2(.165, .075);
  float slab = 1. - smoothstep(.85, 1.25, length(sd));
  grass *= 1. - slab;
  float depth = smoothstep(.62, 1., uv.y);                       // nearer grass moves more
  float gust = .55 + .45 * sin(uv.x * 3.2 - t * .9) * (.6 + .4 * noise(vec2(t * .25, 0.)));
  float blade = fbm(vec2(uv.x * 46., uv.y * 9.) + vec2(t * .55, 0.)) - .5;
  float sway = sin(t * 1.7 + uv.x * 22. + blade * 6.) * .5 + blade;
  uv.x += sway * grass * depth * gust * .0042;
  uv.y += abs(sway) * grass * depth * .0011;

  // ---- heat shimmer above the horizon near the sun ----
  vec2 sun = vec2(.838, .405);
  float ds = length((uv - sun) * vec2(aspect, 1.));
  float near = exp(-ds * 7.);
  uv.y += sin(uv.x * 140. + t * 2.6) * near * .0009;
  uv.x += sin(uv.y * 120. - t * 2.1) * near * .0006;

  vec3 col = texture2D(tex, uv).rgb;

  // ---- grade to match the site: a touch brighter, warmer, richer ----
  col = (col - .5) * 1.06 + .5 + .03;
  float l = dot(col, vec3(.299, .587, .114));
  col = mix(vec3(l), col, 1.1);

  // ---- mist flowing across the field (horizon band + low ground mist) ----
  float band = smoothstep(.36, .5, vUv.y) * (1. - smoothstep(.62, .86, vUv.y));
  float ground = smoothstep(.66, .8, vUv.y) * (1. - smoothstep(.9, 1., vUv.y)) * .55;
  vec2 mp = vec2(vUv.x * 2.4 * aspect, vUv.y * 7.);
  float m1 = fbm(mp + vec2(t * .035, t * .004));
  float m2 = fbm(mp * 1.7 - vec2(t * .052, 0.) + 4.3);
  float mist = smoothstep(.38, .82, m1 * .6 + m2 * .5);
  float mAmt = mist * (band * .34 + ground * .3) * (1. - slab * .8);
  col = mix(col, vec3(1., .965, .9), mAmt);

  // ---- the low sun breathes ----
  float glow = exp(-ds * 4.2) * (.14 + .05 * sin(t * 1.1) + .03 * noise(vec2(t * .7, 3.)));
  col += vec3(1., .86, .6) * glow;

  gl_FragColor = vec4(col, 1.);
}`;

export default function LivePlate({ src }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) return undefined;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sh = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); return s; };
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
      gl.uniform1f(uT, reduce ? 0 : (now - t0) / 1000);
      gl.uniform1f(uA, aspect);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    // only animate while the hero is actually showing
    const hero = canvas.closest('.st-hero');
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (!ready || document.hidden) return;
      if (hero && parseFloat(hero.style.opacity || '1') < 0.01) return;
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
