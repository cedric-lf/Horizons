import * as THREE from "three";
import { rng, TAU, EYE } from "../core/util.js";
import { panoPoint } from "../core/panoWorld.js";

// ---------- birds: a few silhouettes soaring in wide loops, flapping now and then ----------
const BIRD = {
  chough: { col: 0x141110, span: 1.6, flap: 6.5 },
  gull: { col: 0xd8cfc6, span: 2.2, flap: 4.2, tip: 0x3a3330 },
  crow: { col: 0x0d0c0c, span: 1.5, flap: 5.5 },
};
function birdGeometry() {
  // body + two wings; attribute "side": wing tip weight (-1 left, +1 right, 0 body)
  const P = [0, 0, -.25, 0, 0, .3, -.06, 0, 0, .06, 0, 0, -.5, 0, -.02, .5, 0, -.02, -.25, 0, .1, .25, 0, .1];
  const side = [0, 0, 0, 0, -1, 1, -.5, .5];
  const I = [0, 2, 1, 0, 1, 3, 2, 4, 6, 3, 7, 5, 2, 6, 1, 3, 1, 7];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("side", new THREE.Float32BufferAttribute(side, 1)); g.setIndex(I);
  return g;
}
export function birds(S, cfg, ctx) {
  const k = BIRD[cfg.kind] || BIRD.chough, R = rng(31), n = cfg.count;
  const geo = birdGeometry(), phase = new Float32Array(n);
  for (let i = 0; i < n; i++) phase[i] = R() * TAU;
  geo.setAttribute("iPhase", new THREE.InstancedBufferAttribute(phase, 1));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime: ctx.time, uCol: { value: new THREE.Color(k.col) }, uFlap: { value: k.flap } },
    vertexShader: /* glsl */`
      attribute float side, iPhase; uniform float uTime, uFlap; varying float vS;
      void main(){
        float flapping = smoothstep(-.2, .4, sin(uTime * .35 + iPhase * 3.));     // flap, then glide
        float w = sin(uTime * uFlap + iPhase) * .45 * flapping + .08;
        vec3 p = position; p.y += abs(side) * w;
        vS = abs(side);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `uniform vec3 uCol; varying float vS; void main(){ gl_FragColor = vec4(uCol * (1. - vS * .25), 1.); }`,
  });
  const mesh = new THREE.InstancedMesh(geo, m, n); mesh.frustumCulled = false; mesh.renderOrder = 15;
  const birds = Array.from({ length: n }, (_, i) => {
    const arc = cfg.arcs[i % cfg.arcs.length];
    return { c: (arc[0] + arc[1]) / 2, half: (arc[1] - arc[0]) / 2, d: arc[2] + R() * (arc[3] - arc[2]), w: .025 + R() * .02, ph: R() * TAU, el: 7 + R() * 9, sc: k.span * (0.85 + R() * 0.3) };
  });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Pp = new THREE.Vector3(), Pn = new THREE.Vector3(), Sc = new THREE.Vector3();
  const pos = (b, t, out) => {
    const az = (b.c + b.half * Math.sin(t * b.w + b.ph)) * Math.PI / 180, d = b.d * (1 + .12 * Math.cos(t * b.w * 1.7 + b.ph));
    const y = EYE + d * Math.tan((b.el + 2 * Math.sin(t * b.w * 2.3 + b.ph)) * Math.PI / 180);
    return out.set(Math.sin(az) * d, y, -Math.cos(az) * d);
  };
  return {
    object: mesh, lite: true,
    update(t) {
      birds.forEach((b, i) => {
        pos(b, t, Pp); pos(b, t + 0.3, Pn);
        const dx = Pn.x - Pp.x, dz = Pn.z - Pp.z, dy = Pn.y - Pp.y;
        E.set(-Math.atan2(dy, Math.hypot(dx, dz)) * .5, Math.atan2(-dx, -dz), Math.sin(t * b.w * 3 + b.ph) * .25);
        Q.setFromEuler(E); Sc.setScalar(b.sc); M.compose(Pp, Q, Sc); mesh.setMatrixAt(i, M);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- camel caravan walking along a dune crest ----------
function camel(mat) {
  const g = new THREE.Group(), add = (geo, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m; };
  add(new THREE.SphereGeometry(1, 12, 8).scale(1.05, .45, .38), 0, 1.75, 0);           // body
  add(new THREE.SphereGeometry(1, 10, 8).scale(.42, .36, .3), .05, 2.12, 0);           // hump
  add(new THREE.CylinderGeometry(.13, .2, 1.05, 8), .98, 2.15, 0, 0, -.75);            // neck
  add(new THREE.SphereGeometry(1, 10, 8).scale(.3, .14, .13), 1.42, 2.58, 0);          // head
  add(new THREE.CylinderGeometry(.03, .05, .5, 5), -1.02, 1.62, 0, 0, .4);             // tail
  const legs = [[.62, .2], [.62, -.2], [-.62, .2], [-.62, -.2]].map(([x, z]) => {
    const pivot = new THREE.Group(); pivot.position.set(x, 1.55, z); g.add(pivot);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.06, .045, 1.55, 6), mat); leg.position.y = -.78; pivot.add(leg); return pivot;
  });
  // rider / load on some
  return { g, legs };
}
function walker(mat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.16, .22, 1.05, 8), mat); body.position.y = 1.15; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.13, 8, 6), mat); head.position.y = 1.8; g.add(head);
  const legs = [-.08, .08].map((z) => { const p = new THREE.Group(); p.position.set(0, .68, z); const l = new THREE.Mesh(new THREE.CylinderGeometry(.05, .04, .68, 5), mat); l.position.y = -.34; p.add(l); g.add(p); return p; });
  return { g, legs };
}
export function caravan(S, cfg, ctx) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x24140c });
  // follow the crest: for each column, the first pixel under the sky
  const far = S.meta.far * .9, crest = [];
  for (let k = 0; k <= 24; k++) {
    const u = cfg.from[0] + (cfg.to[0] - cfg.from[0]) * k / 24, vg = cfg.from[1] + (cfg.to[1] - cfg.from[1]) * k / 24;
    let v = vg - .03; while (v < vg + .04 && S.depthAt(u, v) >= far) v += .0015;
    const P = panoPoint(S, u, v + .003, ctx.u0);
    crest.push(P.add(P.clone().setY(0).normalize().multiplyScalar(P.length() * .01)));   // just behind the crest line
  }
  const segs = crest.slice(1).map((b, i) => crest[i].distanceTo(b)), L = segs.reduce((a, b) => a + b, 0);
  const at = (s, out) => { let i = 0; while (i < segs.length - 1 && s > segs[i]) { s -= segs[i]; i++; } return out.copy(crest[i]).lerp(crest[i + 1], Math.min(1, s / segs[i])); };
  const P0 = crest[0], dir = crest[crest.length - 1].clone().sub(P0).setY(0).normalize();
  const yaw = Math.atan2(-dir.z, dir.x);            // models face +X
  const group = new THREE.Group();
  const scale = Math.max(1, P0.length() * .033);        // the photo is not to scale: keep them as large as its camels were
  const members = [];
  const guide = walker(mat); group.add(guide.g); members.push({ ...guide, off: 0, kind: "w" });
  for (let i = 0; i < cfg.count; i++) { const c = camel(mat); group.add(c.g); members.push({ ...c, off: (i + 1) * 2.9 * scale, kind: "c" }); }
  members.forEach((m) => m.g.scale.setScalar(scale));
  const span = L + 22 * scale, speed = cfg.speed * scale;
  return {
    object: group, lite: true,
    update(t) {
      const head = (t * speed) % span;
      members.forEach((m) => {
        const s = head - m.off;                           // distance along the crest
        m.g.visible = s > 0 && s < L;
        if (!m.g.visible) return;
        at(s, m.g.position); m.g.position.y -= .25 * scale;
        m.g.rotation.y = yaw;
        const ph = s / (m.kind === "c" ? 1.6 * scale : .7 * scale) * TAU;
        m.legs.forEach((l, i) => { l.rotation.z = Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * .32; });
      });
    },
  };
}
