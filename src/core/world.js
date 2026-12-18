import * as THREE from "three";
import { EYE, TAU, rng } from "./util.js";
import { buildPanoMesh, panoMaterial, panoPoint, panoDirection } from "./panoWorld.js";
import { grass } from "../effects/grass.js";
import { particles, scatter } from "../effects/particles.js";
import { birds, caravan } from "../effects/creatures.js";
import { glare, mist } from "../effects/light.js";
import { poiPanel, tagTex, fadeTex, floorText, footTex } from "../ui/labels.js";

/**
 * One destination: its rebuilt panorama, living details and points of interest, in its own scene.
 * The viewer's eyes are at (0, EYE, 0); -Z faces the column u0 of the panorama.
 */
export function buildWorld(dest, S, env) {
  const scene = new THREE.Scene();
  const ctx = { u0: dest.u0, sunDir: panoDirection(dest.sun[0], dest.sun[1], dest.u0), quality: env.quality, time: env.time, px: env.px };
  const mat = panoMaterial(S, { u0: dest.u0, sun: dest.sun, drift: dest.drift, sway: dest.sway, glow: dest.glow, stars: dest.stars });
  mat.uniforms.uTime = env.time;
  const q = env.quality;
  const full = new THREE.Mesh(buildPanoMesh(S, { nx: Math.round(320 * q), ny: Math.round(160 * q), u0: dest.u0 }), mat);
  const lite = new THREE.Mesh(buildPanoMesh(S, { nx: 112, ny: 56, u0: dest.u0 }), mat);
  full.renderOrder = lite.renderOrder = 10;
  scene.add(full, lite);

  // ---- living details
  const fx = [], E = dest.effects || {}, add = (e) => { if (!e) return; scene.add(e.object); fx.push(e); };
  const P = (u, v) => panoPoint(S, u, v, dest.u0);
  if (E.grass) add(grass(S, E.grass, ctx));
  if (E.birds) add(birds(S, E.birds, ctx));
  if (E.caravan) add(caravan(S, E.caravan, ctx));
  if (E.mist) add(mist(S, E.mist, ctx));
  if (E.glare) add(glare(S, E.glare, ctx));
  if (E.motes) {   // pollen / dust catching the light around the viewer
    const list = scatter(Math.round(E.motes.count * q), 41, (R) => { const a = R() * TAU, r = .8 + R() * E.motes.near; return { p: [Math.sin(a) * r, .25 + R() * 2.6, -Math.cos(a) * r], s: R(), size: .012 + R() * .018 }; });
    add({ object: particles("motes", list, ctx, { additive: true, color: E.motes.color, alpha: .8, scatter: 1 }), lite: false });
  }
  if (E.smoke) {
    const base = P(...E.smoke.at); base.y += 1.5;
    const list = scatter(40, 43, (R) => ({ p: [base.x, base.y, base.z], s: R(), size: 2.2 + R() * 1.5 }));
    add({ object: particles("smoke", list, ctx, { color: E.smoke.color, alpha: .35, life: 9, rise: 9, wind: [3, -1] }), lite: true });
  }
  if (E.steam) {
    const list = scatter(70, 44, (R, i) => { const b = P(...E.steam.at[i % E.steam.at.length]); return { p: [b.x + (R() - .5) * 2.5, b.y + .2, b.z + (R() - .5) * 2], s: R(), size: 1.6 + R() * 1.4 }; });
    add({ object: particles("smoke", list, ctx, { color: [.93, .94, .95], alpha: .22, life: 7, rise: 5, wind: [.6, .3] }), lite: true });
  }
  if (E.embers) {
    const b = P(...E.embers.at); b.y += .3;
    const list = scatter(E.embers.count, 45, (R) => ({ p: [b.x + (R() - .5) * .6, b.y, b.z + (R() - .5) * .6], s: R(), size: .05 + R() * .05, c: [1, .55 + R() * .3, .15] }));
    add({ object: particles("embers", list, ctx, { additive: true, life: 3.2, rise: 4.5 }), lite: true });
  }
  if (E.sand) {
    const list = scatter(Math.round(E.sand.count * q), 46, (R) => { const a = R() * TAU, r = 1 + R() * 10; return { p: [Math.sin(a) * r, .03, -Math.cos(a) * r], s: R(), size: .012 + R() * .012 }; });
    add({ object: particles("sand", list, ctx, { color: [.95, .72, .45], alpha: .5, life: 2.5, rise: 3.2, wind: [.9, .3] }), lite: false });
  }
  if (E.leaves) {
    const R = rng(47), list = [];
    while (list.length < E.leaves.count) {
      const [ua, ub] = E.leaves.area[(R() * E.leaves.area.length) | 0], u = ua + R() * (ub - ua), v = .08 + R() * .3;
      if (S.maskAt(u, v, 1) < .3) continue;                        // start inside the foliage
      const p = P(u, v); if (p.distanceTo(new THREE.Vector3(0, EYE, 0)) > 22) continue;
      list.push({ p: [p.x, p.y, p.z], s: R(), size: .16 + R() * .1, c: E.leaves.color[(R() * E.leaves.color.length) | 0] });
    }
    add({ object: particles("leaves", list, ctx, { life: 11, rise: 9, wind: [.5, .2], alpha: 1 }), lite: false });
  }

  // ---- points of interest
  const poi = new THREE.Group(); poi.visible = false; scene.add(poi);
  const poiMats = [], panels = [];
  const eye = new THREE.Vector3(0, EYE, 0);
  const onSphere = (v, r) => v.clone().sub(eye).normalize().multiplyScalar(r).add(eye);
  (dest.poi || []).forEach((o) => {
    const col = new THREE.Color(o.col);
    const m = () => { const x = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthTest: false }); poiMats.push(x); return x; };
    const anchor = P(...(o.at || o.path[0])); anchor.y += .1;
    const dist = anchor.distanceTo(eye);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(Math.max(.05, dist * .009), 16, 12), m()); dot.position.copy(anchor); dot.renderOrder = 100; poi.add(dot);
    if (o.path) {
      const pts = o.path.map(([u, v]) => { const p = P(u, v); p.y += .08 + p.distanceTo(eye) * .006; return p; });
      poi.add(track(pts, eye, m()));
      const tg = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex("Start", o.col), transparent: true, depthTest: false, opacity: 0 }));
      tg.position.copy(onSphere(anchor, Math.min(dist, 4.5))).y += .3; tg.renderOrder = 101; poi.add(tg); panels.push({ s: tg, tag: true });
    }
    // panel floating above the place, joined to it by a thin line
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: poiPanel(o), transparent: true, depthTest: false, opacity: 0 }));
    const ppos = onSphere(anchor, 6.5); ppos.y = Math.max(ppos.y, EYE - .2) + (o.up || 1.35); sp.position.copy(ppos); sp.renderOrder = 102; poi.add(sp); panels.push({ s: sp });
    const lm = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0, depthTest: false }); poiMats.push(lm);
    const lineEnd = onSphere(anchor, 6.4);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([ppos.clone().setY(ppos.y - .45), lineEnd]), lm); line.renderOrder = 100; poi.add(line);
  });

  // ---- steps to leave, always under your gaze
  const exit = new THREE.Group(); scene.add(exit);
  const stepMat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
  const fl = footTex(-1), fr = footTex(1), exitParts = [];
  [-2.5, -1.9, -1.3].forEach((z, j) => {
    const side = j % 2 ? 1 : -1, f = new THREE.Mesh(new THREE.PlaneGeometry(.17, .34), stepMat(side > 0 ? fr : fl));
    f.rotation.set(-Math.PI / 2, 0, Math.PI); f.position.set(side * .09, .02, z); f.renderOrder = 60; exit.add(f); exitParts.push({ m: f, j });
  });
  { const t = new THREE.Mesh(new THREE.PlaneGeometry(1.6 * .7, .36 * .7), stepMat(floorText("Step back to leave"))); t.rotation.set(-Math.PI / 2, 0, 0); t.position.set(0, .02, -.6); t.renderOrder = 60; exit.add(t); exitParts.push({ m: t, txt: true }); }
  exit.position.y = Math.max(0, P(.5, .995).y);

  let lod = null;
  const W = {
    scene, S, dest, ctx, poi, poiMats, panels, exit, exitParts, mat, avg: S.meta.avg,
    setFull(on) { if (lod === on) return; lod = on; full.visible = on; lite.visible = !on; fx.forEach((e) => { e.object.visible = on || e.lite; }); },
    update(t, cam) { fx.forEach((e) => { if (e.update && e.object.visible) e.update(t, cam); }); },
    /** stencil 0 = draw everywhere; n = only inside portal n */
    setStencil(ref) {
      if (W._ref === ref) return; W._ref = ref;
      scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach((m) => {
        m.stencilWrite = ref > 0; m.stencilRef = ref; m.stencilFunc = THREE.EqualStencilFunc; m.stencilFail = m.stencilZFail = m.stencilZPass = THREE.KeepStencilOp;
      }); });
    },
  };
  W.setFull(false);
  return W;
}

/** a glowing track: a tube whose thickness grows with distance, fading out at its far end */
function track(pts, eye, mat) {
  const curve = new THREE.CatmullRomCurve3(pts), N = 160, R = 6, pos = [], uv = [], idx = [];
  const frames = curve.computeFrenetFrames(N, false);
  for (let i = 0; i <= N; i++) {
    const t = i / N, c = curve.getPointAt(t), r = Math.max(.03, c.distanceTo(eye) * .0055);
    for (let k = 0; k <= R; k++) {
      const a = k / R * TAU, n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).add(frames.binormals[i].clone().multiplyScalar(Math.sin(a)));
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); uv.push(t, k / R);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < R; k++) { const a = i * (R + 1) + k, b = a + R + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  mat.alphaMap = fadeTex;
  const m = new THREE.Mesh(g, mat); m.renderOrder = 100; return m;
}
