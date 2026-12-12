// Light Rays — vanilla JS port of the React Bits component (reactbits.dev, David Haz,
// MIT + Commons Clause). Same shader; React hooks replaced by plain DOM code.
import { Renderer, Program, Triangle, Mesh } from './vendor/ogl.mjs';

const hexToRgb = hex => {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [1, 1, 1];
};

const vert = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const frag = `precision highp float;
uniform float iTime;
uniform vec2  iResolution;
uniform vec2  rayPos;
uniform vec2  rayDir;
uniform vec3  raysColor;
uniform float raysSpeed;
uniform float lightSpread;
uniform float rayLength;
uniform float fadeDistance;
uniform float saturation;
uniform vec2  mousePos;
uniform float mouseInfluence;
uniform float noiseAmount;
uniform float distortion;
varying vec2 vUv;

float noise(vec2 st) {
  return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123);
}

float rayStrength(vec2 raySource, vec2 rayRefDirection, vec2 coord, float seedA, float seedB, float speed) {
  vec2 sourceToCoord = coord - raySource;
  vec2 dirNorm = normalize(sourceToCoord);
  float cosAngle = dot(dirNorm, rayRefDirection);
  float distortedAngle = cosAngle + distortion * sin(iTime * 2.0 + length(sourceToCoord) * 0.01) * 0.2;
  float spreadFactor = pow(max(distortedAngle, 0.0), 1.0 / max(lightSpread, 0.001));
  float distance = length(sourceToCoord);
  float maxDistance = iResolution.x * rayLength;
  float lengthFalloff = clamp((maxDistance - distance) / maxDistance, 0.0, 1.0);
  float fadeFalloff = clamp((iResolution.x * fadeDistance - distance) / (iResolution.x * fadeDistance), 0.5, 1.0);
  float baseStrength = clamp(
    (0.45 + 0.15 * sin(distortedAngle * seedA + iTime * speed)) +
    (0.3 + 0.2 * cos(-distortedAngle * seedB + iTime * speed)),
    0.0, 1.0);
  return baseStrength * lengthFalloff * fadeFalloff * spreadFactor;
}

void main() {
  vec2 coord = vec2(gl_FragCoord.x, iResolution.y - gl_FragCoord.y);
  vec2 finalRayDir = rayDir;
  if (mouseInfluence > 0.0) {
    vec2 mouseScreenPos = mousePos * iResolution.xy;
    vec2 mouseDirection = normalize(mouseScreenPos - rayPos);
    finalRayDir = normalize(mix(rayDir, mouseDirection, mouseInfluence));
  }
  vec4 rays1 = vec4(1.0) * rayStrength(rayPos, finalRayDir, coord, 36.2214, 21.11349, 1.5 * raysSpeed);
  vec4 rays2 = vec4(1.0) * rayStrength(rayPos, finalRayDir, coord, 22.3991, 18.0234, 1.1 * raysSpeed);
  vec4 c = rays1 * 0.5 + rays2 * 0.4;
  if (noiseAmount > 0.0) {
    float n = noise(coord * 0.01 + iTime * 0.1);
    c.rgb *= (1.0 - noiseAmount + noiseAmount * n);
  }
  float brightness = 1.0 - (coord.y / iResolution.y);
  c.x *= 0.1 + brightness * 0.8;
  c.y *= 0.3 + brightness * 0.6;
  c.z *= 0.5 + brightness * 0.5;
  if (saturation != 1.0) {
    float gray = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    c.rgb = mix(vec3(gray), c.rgb, saturation);
  }
  c.rgb *= raysColor;
  gl_FragColor = c;
}`;

export function lightRays(container, {
  originX = 0.5,            // horizontale bron, 0–1 van de breedte (boven het beeld)
  raysColor = '#ffffff',
  raysSpeed = 1,
  lightSpread = 1,
  rayLength = 2,
  fadeDistance = 1,
  saturation = 1,
  followMouse = true,
  mouseInfluence = 0.1,
  noiseAmount = 0,
  distortion = 0
} = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try {
    renderer = new Renderer({ dpr: Math.min(devicePixelRatio, 2), alpha: true });
  } catch {
    return; // geen WebGL: de CSS-gloed eronder blijft staan
  }
  const gl = renderer.gl;
  gl.canvas.style.width = '100%';
  gl.canvas.style.height = '100%';
  container.appendChild(gl.canvas);

  const uniforms = {
    iTime: { value: 0 },
    iResolution: { value: [1, 1] },
    rayPos: { value: [0, 0] },
    rayDir: { value: [0, 1] },
    raysColor: { value: hexToRgb(raysColor) },
    raysSpeed: { value: raysSpeed },
    lightSpread: { value: lightSpread },
    rayLength: { value: rayLength },
    fadeDistance: { value: fadeDistance },
    saturation: { value: saturation },
    mousePos: { value: [0.5, 0.5] },
    mouseInfluence: { value: still ? 0 : mouseInfluence },
    noiseAmount: { value: noiseAmount },
    distortion: { value: distortion }
  };
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program: new Program(gl, { vertex: vert, fragment: frag, uniforms }) });

  const place = () => {
    renderer.dpr = Math.min(devicePixelRatio, 2);
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h);
    const W = w * renderer.dpr, H = h * renderer.dpr;
    uniforms.iResolution.value = [W, H];
    uniforms.rayPos.value = [originX * W, -0.2 * H];
    if (still) renderer.render({ scene: mesh });
  };

  const mouse = { x: 0.5, y: 0.5 }, smooth = { x: 0.5, y: 0.5 };
  if (followMouse && !still) {
    addEventListener('mousemove', e => {
      const r = container.getBoundingClientRect();
      mouse.x = (e.clientX - r.left) / r.width;
      mouse.y = (e.clientY - r.top) / r.height;
    }, { passive: true });
  }

  let raf = 0, visible = true;
  const loop = t => {
    uniforms.iTime.value = t * 0.001;
    smooth.x = smooth.x * 0.92 + mouse.x * 0.08;
    smooth.y = smooth.y * 0.92 + mouse.y * 0.08;
    uniforms.mousePos.value = [smooth.x, smooth.y];
    renderer.render({ scene: mesh });
    if (visible) raf = requestAnimationFrame(loop);
  };

  addEventListener('resize', place);
  place();
  if (still) { uniforms.iTime.value = 4; renderer.render({ scene: mesh }); return; }

  // alleen tekenen zolang de hero in beeld is
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) raf = requestAnimationFrame(loop);
  }).observe(container);
}
