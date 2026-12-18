import * as THREE from "three";
import { EYE, GLSL_NOISE, canvasTex } from "../core/util.js";
import { panoPoint, panoDirection } from "../core/panoWorld.js";

// ---------- sun glare: a soft bloom on the sun and faint lens ghosts when looking towards it ----------
const glowTex = canvasTex(256, 256, (c) => {
  const r = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(255,248,230,1)"); r.addColorStop(.08, "rgba(255,228,170,.9)"); r.addColorStop(.3, "rgba(255,170,90,.25)"); r.addColorStop(1, "rgba(255,140,60,0)");
  c.fillStyle = r; c.fillRect(0, 0, 256, 256);
});
const ringTex = canvasTex(128, 128, (c) => {
  const r = c.createRadialGradient(64, 64, 30, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,.05)"); r.addColorStop(.8, "rgba(255,255,255,.35)"); r.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = r; c.fillRect(0, 0, 128, 128);
});
export function glare(S, cfg, ctx) {
  const group = new THREE.Group();
  const sm = (map, color, o) => new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: o });
  const sun = new THREE.Sprite(sm(glowTex, 0xffffff, .55)); sun.renderOrder = 40;
  const D = 600; sun.position.copy(ctx.sunDir).multiplyScalar(D).add(new THREE.Vector3(0, EYE, 0)); sun.scale.setScalar(D * .5 * (cfg.size || 1)); group.add(sun);
  const ghosts = [[.35, .06, 0xffb070], [.6, .035, 0x9fd4ff], [1.15, .09, 0xffd090], [1.5, .05, 0xb0ffcf]].map(([k, s, c]) => {
    const g = new THREE.Sprite(sm(ringTex, c, 0)); g.renderOrder = 41; g.userData = { k, s }; group.add(g); return g;
  });
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  return {
    object: group, lite: false,
    update(t, cam) {
      sun.material.opacity = .5 + .05 * Math.sin(t * .7);
      v.copy(sun.position).project(cam);                                  // sun in screen space
      const on = v.z < 1 && Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3;
      const k = on ? Math.max(0, 1 - Math.hypot(v.x, v.y) / 1.4) : 0;
      ghosts.forEach((g) => {
        const { k: f, s } = g.userData;
        w.set(v.x * (1 - 2 * f), v.y * (1 - 2 * f), .5).unproject(cam).sub(cam.position).normalize().multiplyScalar(4).add(cam.position);
        g.position.copy(w); g.scale.setScalar(s * 4 * 2); g.material.opacity = k * .35;
      });
    },
  };
}

// ---------- drifting mist in a valley ----------
export function mist(S, cfg, ctx) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: ctx.time, uAlpha: { value: cfg.alpha }, uCol: { value: new THREE.Color(0xe9ece8) } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha; uniform vec3 uCol; varying vec2 vUv; ${GLSL_NOISE}
      void main(){
        float n = fbm(vec2(vUv.x * 14. + uTime * .015, vUv.y * 2.2 - uTime * .01));
        float band = smoothstep(0., .35, vUv.y) * (1. - smoothstep(.55, 1., vUv.y));
        float a = smoothstep(.35, .8, n) * band * uAlpha * smoothstep(0., .08, vUv.x) * (1. - smoothstep(.92, 1., vUv.x));
        gl_FragColor = vec4(uCol, a);
      }`,
  });
  const group = new THREE.Group();
  // two layers of mist at different distances: they slide past each other as you look around
  const a0 = (cfg.from - ctx.u0) * Math.PI * 2, a1 = (cfg.to - ctx.u0) * Math.PI * 2;
  cfg.r.forEach((r, i) => {
    const y0 = r * Math.tan(cfg.el[0] * Math.PI / 180), y1 = r * Math.tan(cfg.el[1] * Math.PI / 180);
    const g = new THREE.CylinderGeometry(r, r, y1 - y0, 64, 1, true, Math.PI - a1, a1 - a0);   // three's theta 0 is +Z
    const m = new THREE.Mesh(g, mat); m.position.y = EYE + (y0 + y1) / 2; m.renderOrder = 18 + i;
    group.add(m);
  });
  return { object: group, lite: true };
}

// ---------- sunbeams through the bay window of the living room ----------
// Each pane casts a box of light along the sun direction, cut where it meets the room.
// The shader integrates a dusty density along the view ray inside the box (cheap ray-box march).
export function windowBeams(S, cfg, ctx) {
  const panes = cfg.panes, sunIn = ctx.sunDir.clone().negate();          // light travels away from the sun
  const group = new THREE.Group(), boxes = [];
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: ctx.time, uCol: { value: new THREE.Color(1, .7, .4) }, uK: { value: cfg.alpha ?? .05 } },
    vertexShader: /* glsl */`
      varying vec3 vL, vCam, vScale;
      void main(){
        vL = position; vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
        vScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uK; uniform vec3 uCol; varying vec3 vL, vCam, vScale; ${GLSL_NOISE}
      float dens(vec3 q){
        float e = smoothstep(.5, .28, abs(q.x)) * smoothstep(.5, .3, abs(q.y));
        float a = smoothstep(-.5, -.42, q.z) * (1. - smoothstep(.2, .5, q.z) * .7);
        return e * a * (.55 + .45 * vnoise(vec2(q.x * 9. + q.z * 3. + uTime * .07, q.y * 4. - uTime * .05)));
      }
      void main(){
        vec3 d = vL - vCam; float tf = 1.;
        vec3 inv = 1. / d, t0 = (-.5 - vCam) * inv, t1 = (.5 - vCam) * inv;
        float tn = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z)); tn = clamp(tn, 0., 1.);
        vec3 a = vCam + d * tn; float L = length((vL - a) * vScale);
        float s = 0.; for (int i = 0; i < 6; i++) s += dens(mix(a, vL, (float(i) + .5) / 6.));
        gl_FragColor = vec4(uCol * s / 6. * min(L, 6.) * uK, 1.);
      }`,
  });
  const eye = new THREE.Vector3(0, EYE, 0), dir = new THREE.Vector3(), Q = new THREE.Vector3();
  const roomDepth = (p) => { dir.copy(p).sub(eye); const d = dir.length(); dir.divideScalar(d); const lon = Math.atan2(dir.x, -dir.z), lat = Math.asin(dir.y); return [d, S.depthAt(lon / (Math.PI * 2) + ctx.u0, .5 - lat / Math.PI)]; };
  panes.forEach(([u0, u1, v0, v1]) => {
    const c = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => cfg.depth
      ? panoDirection(u, v, ctx.u0, new THREE.Vector3()).multiplyScalar(cfg.depth).add(eye)
      : panoPoint(S, u, v, ctx.u0, new THREE.Vector3()));
    const center = c.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(.25);
    const right = c[1].clone().sub(c[0]), up = c[0].clone().sub(c[3]);
    const z = sunIn.clone(), x = right.clone().sub(z.clone().multiplyScalar(right.dot(z))), wx = x.length(); x.normalize();
    const y = new THREE.Vector3().crossVectors(z, x).normalize(), wy = Math.abs(up.dot(y));
    // how far the light travels before it meets the room
    let len = 1.5; for (; len < 14; len += .1) { Q.copy(center).addScaledVector(z, len); const [d, room] = roomDepth(Q); if (len > 1.5 && d > room) break; }
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    m.scale.set(wx, wy, len); m.position.copy(center).addScaledVector(z, len / 2);
    m.renderOrder = 25; group.add(m);
    const n = new THREE.Vector3().crossVectors(right, up).normalize();
    boxes.push({ center, x, y, z, wx, wy, len, right: right.clone().normalize(), up: up.clone().normalize(), hw: right.length() / 2, hh: up.length() / 2, n });
  });
  return { object: group, lite: true, boxes };
}
