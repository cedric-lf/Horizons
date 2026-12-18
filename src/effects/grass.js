import * as THREE from "three";
import { TAU, EYE, rng } from "../core/util.js";
import { panoPoint } from "../core/panoWorld.js";

// Grass blades and wild flowers planted on the rebuilt ground, coloured from the photo
// underneath them so they blend in, swaying in the wind. They give the foreground its depth.
const VS = /* glsl */`
  attribute vec3 iPos; attribute vec3 iCol; attribute vec4 iParam;
  uniform float uTime; uniform vec3 uSun; uniform vec2 uWind;
  varying vec3 vCol;
  vec2 bendAt(float y, float h, float ph){
    float gust = sin(uTime * .8 + iPos.x * .22 + iPos.z * .17) * .5 + .5;
    float b = (sin(uTime * 2.2 + ph) * .3 + gust * .8 + .15) * y * y * h * .5;
    return uWind * b;
  }
  void main(){
    float h = iParam.x, w = iParam.y, yaw = iParam.z, ph = iParam.w;
    #ifdef FLOWER
      float y = 1.;
      vec3 p = position * w + vec3(0., h, 0.);
    #else
      float y = position.y;
      vec3 p = vec3(position.x * w, y * h, 0.);
      float cs = cos(yaw), sn = sin(yaw); p = vec3(p.x * cs, p.y, p.x * sn);
    #endif
    vec2 b = bendAt(y, h, ph); p.xz += b; p.y -= dot(b, b) * .6 / h;
    vec4 wp = modelMatrix * vec4(iPos + p, 1.);
    vec3 V = normalize(cameraPosition - wp.xyz);
    float back = pow(max(dot(-V, uSun), 0.), 5.) * y;
    #ifdef FLOWER
      vCol = iCol * (.85 + back * .6);
    #else
      vCol = iCol * mix(.5, 1.1, y) + back * vec3(1., .78, .42) * .45;
    #endif
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const FS = /* glsl */`varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.); }`;

function bladeGeometry() {
  const rows = 5, pos = [], idx = [];
  for (let j = 0; j < rows; j++) {
    const y = j / (rows - 1), w = Math.pow(1 - y, 0.85) * 0.5;
    pos.push(-w, y, 0, w, y, 0);
  }
  for (let j = 0; j < rows - 1; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

export function grass(S, cfg, ctx) {
  const R = rng(11), n = Math.round(cfg.count * ctx.quality), P = new THREE.Vector3();
  const blades = [], flowers = [];
  const flowerCols = [[1.0, 0.86, 0.2], [0.98, 0.97, 0.92], [0.78, 0.45, 0.85], [0.95, 0.7, 0.25]];
  let tries = 0;
  while (blades.length < n && tries++ < n * 40) {
    const a = R() * TAU, r = cfg.rMin + Math.pow(R(), 1.5) * (cfg.rMax - cfg.rMin);
    const x = Math.sin(a) * r, z = -Math.cos(a) * r;
    const lon = Math.atan2(x, -z), lat = Math.atan2(-EYE, r);
    const u = (((lon / TAU + ctx.u0) % 1) + 1) % 1, v = 0.5 - lat / Math.PI;
    const d = S.depthAt(u, v);
    if (Math.abs(d / Math.hypot(r, EYE) - 1) > 0.3) continue;           // not open ground
    const [cr, cg, cb] = S.colorAt(u, v);
    if (cfg.select === "meadow" && !(cg > cr * 0.9 && cg > cb * 1.12 && cg > 0.16)) continue;
    if (cfg.select === "scrub" && !(cg > cr * 0.82 && cg > cb * 1.3 && cg > 0.18)) continue;
    panoPoint(S, u, v, ctx.u0, P);
    const tuft = cfg.select === "scrub" ? 7 : 1;
    for (let k = 0; k < tuft; k++) {
      const jx = tuft > 1 ? (R() - .5) * .22 : 0, jz = tuft > 1 ? (R() - .5) * .22 : 0;
      const shade = 0.82 + R() * 0.4, dry = cfg.dry ? 1.1 : 1;
      const col = [cr * shade * dry, cg * shade, cb * shade * 0.9];
      const h = cfg.hMin + R() * (cfg.hMax - cfg.hMin), w = 0.010 + R() * 0.012 + r * 0.0012;
      blades.push([P.x + jx, P.y - 0.02, P.z + jz, ...col, h, w, R() * TAU, R() * TAU]);
      if (R() < (cfg.flowers || 0)) flowers.push([P.x + jx, P.y - 0.02, P.z + jz, ...flowerCols[(R() * 4) | 0], h * (0.7 + R() * 0.3), 0.016 + r * 0.0012, 0, R() * TAU]);
    }
  }
  const sun = ctx.sunDir.clone();
  const make = (list, geo, flower) => {
    const N = list.length, A = (k) => new THREE.InstancedBufferAttribute(new Float32Array(N * k), k);
    const ip = A(3), ic = A(3), ia = A(4);
    list.forEach((b, i) => { ip.setXYZ(i, b[0], b[1], b[2]); ic.setXYZ(i, b[3], b[4], b[5]); ia.setXYZW(i, b[6], b[7], b[8], b[9]); });
    geo.setAttribute("iPos", ip); geo.setAttribute("iCol", ic); geo.setAttribute("iParam", ia); geo.instanceCount = N;
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, defines: flower ? { FLOWER: 1 } : {},
      uniforms: { uTime: ctx.time, uSun: { value: sun }, uWind: { value: new THREE.Vector2(0.8, 0.45) } } });
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 20; return mesh;
  };
  const group = new THREE.Group();
  if (blades.length) group.add(make(blades, bladeGeometry(), false));
  if (flowers.length) {
    const fg = new THREE.InstancedBufferGeometry().copy(new THREE.IcosahedronGeometry(1, 0));
    group.add(make(flowers, fg, true));
  }
  return { object: group, lite: false };
}
