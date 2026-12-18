import * as THREE from "three";

export const PI = Math.PI, TAU = Math.PI * 2;
export const $ = (s) => document.querySelector(s);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const EYE = 1.6; // metres, eye height the panoramas were captured at

/** equirect (u,v) -> unit direction. u = 0.5 looks down -Z. */
export function dirFromUV(u, v, out = new THREE.Vector3()) {
  const lon = (u - 0.5) * TAU, lat = (0.5 - v) * PI, c = Math.cos(lat);
  return out.set(c * Math.sin(lon), Math.sin(lat), -c * Math.cos(lon));
}
export function uvFromDir(d) {
  const lon = Math.atan2(d.x, -d.z), lat = Math.asin(clamp(d.y / d.length(), -1, 1));
  return [lon / TAU + 0.5, 0.5 - lat / PI];
}

/** canvas -> texture */
export function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** deterministic random */
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

/** shared GLSL helpers */
export const GLSL_NOISE = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.3; a *= .5; } return s / .9375; }
`;
