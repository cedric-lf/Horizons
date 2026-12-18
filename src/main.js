import * as THREE from "three";
import { $, PI, EYE, clamp, lerp, smooth, wrap } from "./core/util.js";
import { loadScene } from "./core/assets.js";
import { buildWorld } from "./core/world.js";
import { buildRoom, buildCard, ROOM_MAX_CARDS } from "./core/room.js";
import { createSensors } from "./core/sensors.js";
import { ACTIVITIES, ROOM, DESTINATIONS } from "./config.js";
import { icon } from "./ui/icons.js";
import { AU, audioInit, sfx, setLevels, toggleSound } from "./audio/sound.js";

// ---------------------------------------------------------------- renderer
const mobile = matchMedia("(pointer: coarse)").matches;
const quality = mobile ? .75 : 1;
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: location.hash.includes("capture") });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x14110e, 1);
renderer.autoClear = false;
document.body.prepend(renderer.domElement);
const cam = new THREE.PerspectiveCamera(62, 1, .05, 3000); cam.rotation.order = "YXZ";
const env = { quality, time: { value: 0 }, px: { value: 500 } };
function resize() { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener("resize", resize); resize();

// ---------------------------------------------------------------- UI
const note = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(note.h); note.h = setTimeout(() => t.classList.remove("on"), 5000); };
$("#back").innerHTML = icon("arrowLeft", 18) + "<span>Step back</span>";
$("#dockbtn").innerHTML = icon("plus"); $("#vrbtn").innerHTML = icon("glasses"); $("#arbtn").innerHTML = icon("camera"); $("#gyro").innerHTML = icon("rotate3d");
const soundIcon = () => { $("#sbtn").innerHTML = icon(AU.on ? "volume" : "volumeX"); }; soundIcon();
$("#sbtn").onclick = () => { toggleSound(); soundIcon(); };
let dockT = 0; const setDock = (o) => { $("#dock").classList.toggle("open", o); clearTimeout(dockT); if (o) dockT = setTimeout(() => setDock(false), 5000); };
$("#dockbtn").onclick = () => setDock(!$("#dock").classList.contains("open"));
$("#dmenu").addEventListener("click", () => { if ($("#dock").classList.contains("open")) setDock(true); });
$("#cta").onclick = () => note("Next step: dates and travellers (mock-up)");
const progress = (k) => { $("#loader .bar i").style.width = Math.round(k * 100) + "%"; };

// ---------------------------------------------------------------- state
let room, cards = [], act = -1, p = 0, dir = 0, tgt = -1, tgtSince = 0, lastMove = 0, t = 0, last = performance.now(), mode = "";
let by = 0, bp = 0, mx = 0, my = 0, cy = 0, cp = 0, pcy = 0, pcp = 0, kk = .7, down = null, wheelT = 0, lastTgt = -1;
const sel = new Set();
const sensors = createSensors({ onNote: note, onStep: stepDetected });
const V = new THREE.Vector3(), F = new THREE.Vector3(), Hs = new THREE.Vector3(), P1 = new THREE.Vector3(), P2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Qy = new THREE.Quaternion(), Qx = new THREE.Quaternion();
const AR = { on: false, stream: null, tex: null }, VR = { on: false };

// ---------------------------------------------------------------- loading
async function init() {
  const ids = [ROOM.id, ...DESTINATIONS.map((d) => d.id)];
  let done = 0; const tick = () => progress(++done / (ids.length + 1));
  const scenes = await Promise.all(ids.map((id) => loadScene(id).then((s) => { tick(); return s; })));
  room = buildRoom(scenes[0], ROOM, env);
  DESTINATIONS.forEach((d, i) => {
    const w = buildWorld(d, scenes[i + 1], env);
    const c = buildCard(i, d, w, ROOM); room.scene.add(c.g); cards.push(c);
  });
  progress(1);
  ACTIVITIES.forEach(([k, l]) => {
    const b = document.createElement("button"); b.className = "chip"; b.textContent = l; b.setAttribute("aria-pressed", "false");
    b.onclick = () => { sel.has(k) ? sel.delete(k) : sel.add(k); b.classList.toggle("on"); b.setAttribute("aria-pressed", sel.has(k)); layout(); };
    $("#top").appendChild(b);
  });
  layout(true);
  if (sensors.available) $("#gyro").classList.add("show");
  // compile every shader before showing anything
  cards.forEach((c) => { c.world.setFull(true); renderer.compile(c.world.scene, cam); c.world.setFull(false); });
  renderer.compile(room.scene, cam);
  $("#loader").classList.add("done");
  window.ready = true;
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- activities: best matches in the middle
const ORDER = [1, 2, 0, 3];
function layout(snap) {
  const sc = cards.map((c) => { if (!sel.size) return .5; let v = 0; sel.forEach((k) => (v += c.dest.scores[k] || 0)); return v / sel.size; });
  cards.map((_, i) => i).sort((a, b) => sc[b] - sc[a]).forEach((ci, r) => { const c = cards[ci]; c.ta = ROOM.card.slots[ORDER[r]] * PI / 180; if (snap) c.a = c.ta; });
  cards.forEach((c, i) => c.drawLabel(sel.size ? Math.round(sc[i] * 100) : null));
}

// ---------------------------------------------------------------- entering / leaving
function go(i) { if (act < 0 && dir === 0 && i >= 0) { cards[i].f0 = cy; act = i; dir = 1; sfx("whoosh", 1); } }
function back() {
  if (act < 0 || dir < 0) return;
  if (p >= .58) {   // turn the landscape (not you) so that the window is right behind you, then walk out through it
    const c = cards[act], u = wrap(cy + c.a);
    c.exit += u; cy -= u; c.f0 = -c.a; kk = .7; by = cy - sensors.yaw + mx * kk;
  }
  dir = -1; sfx("whoosh", -1);
}
function stepDetected(t0) {
  if (performance.now() - lastMove < 500) return;            // turning, not stepping
  if (act < 0 && dir === 0 && tgt >= 0 && t0 - tgtSince > 700) go(tgt);
  else if (act >= 0 && p >= .999 && dir === 0) back();
}
$("#back").onclick = back;

// ---------------------------------------------------------------- input
const cvn = renderer.domElement, rc = new THREE.Raycaster();
cvn.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, m: 0 }; cvn.setPointerCapture(e.pointerId); setDock(false); });
cvn.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; }
  if (down) { const dx = e.clientX - down.x, dy = e.clientY - down.y; down.m += Math.abs(dx) + Math.abs(dy); down.x = e.clientX; down.y = e.clientY; by += dx * .005; bp = clamp(bp + dy * .004, -1.2, 1.2); }
});
cvn.addEventListener("pointerup", (e) => {
  const tap = down && down.m < 6; down = null; if (!tap) return;
  if (VR.on) { if (act < 0) go(tgt); else if (p > .95) back(); return; }
  cam.updateMatrixWorld(); rc.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: -e.clientY / innerHeight * 2 + 1 }, cam);
  if (act < 0) {
    const h = rc.intersectObjects(cards.flatMap((c) => [c.win, ...c.steps]), false)[0];
    if (h) { const j = h.object.userData.i; if (h.object === cards[j].win || j === tgt) go(j); }
  } else if (p > .95) {
    const c = cards[act]; c.cam.updateMatrixWorld(); rc.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: -e.clientY / innerHeight * 2 + 1 }, c.cam);
    if (rc.intersectObjects(c.world.exit.children, false)[0]) back();
  }
});
addEventListener("keydown", (e) => {
  if (["ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); if (act < 0) go(tgt); }
  else if (["ArrowDown", "Escape"].includes(e.key)) back();
  else if (e.key === "ArrowLeft") by += .2; else if (e.key === "ArrowRight") by -= .2;
});
addEventListener("wheel", (e) => { const n = performance.now(); if (n - wheelT < 900 || Math.abs(e.deltaY) < 6) return; wheelT = n; e.deltaY < 0 ? go(tgt) : back(); }, { passive: true });
$("#gyro").onclick = async () => { const on = await sensors.enable(); $("#gyro").classList.toggle("on", sensors.on); if (on) $("#gyro").title = "Recenter view"; };

// ---------------------------------------------------------------- your real room (camera) and headset mode
async function setAR(on) {
  if (on) {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      AR.stream = st; const v = $("#cam"); v.srcObject = st; await v.play();
      AR.tex = new THREE.VideoTexture(v); AR.tex.colorSpace = THREE.SRGBColorSpace; AR.on = true;
    } catch (e) { note("Camera unavailable. Allow camera access (the page must be served over HTTPS)."); return; }
  } else { if (AR.stream) AR.stream.getTracks().forEach((x) => x.stop()); AR.stream = null; AR.on = false; $("#cam").srcObject = null; }
  $("#arbtn").classList.toggle("on", AR.on);
  room.scene.background = AR.on ? AR.tex : null;
  room.mesh.visible = room.beams.object.visible = room.dust.visible = !AR.on;
}
$("#arbtn").onclick = () => setAR(!AR.on);
function fitVideo(aspect) {
  if (!AR.tex) return; const v = $("#cam"), vw = v.videoWidth || 16, vh = v.videoHeight || 9; let rx = 1, ry = 1;
  if (vw / vh > aspect) rx = vh * aspect / vw; else ry = vw / (vh * aspect);
  AR.tex.repeat.set(rx, ry); AR.tex.offset.set((1 - rx) / 2, (1 - ry) / 2);
}
const rtE = new THREE.WebGLRenderTarget(2, 2, { stencilBuffer: true, depthBuffer: true }), dScene = new THREE.Scene(), dCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), eyeCam = new THREE.PerspectiveCamera(90, 1, .05, 3000);
rtE.texture.colorSpace = THREE.SRGBColorSpace;
dScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { tex: { value: rtE.texture } }, depthTest: false, depthWrite: false,
  vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }",
  fragmentShader: "uniform sampler2D tex; varying vec2 v; void main(){ vec2 c = v * 2. - 1.; float r = dot(c, c); vec2 u = c * (1. + .22 * r + .24 * r * r) * .5 + .5; gl_FragColor = (u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1.) ? vec4(0., 0., 0., 1.) : texture2D(tex, u); }" })));
async function setVR(on) {
  if (on && !sensors.on) { await sensors.enable(); $("#gyro").classList.toggle("on", sensors.on); }
  VR.on = on; document.body.classList.toggle("vr", on); $("#vrbtn").classList.toggle("on", on);
  try { if (on) await document.documentElement.requestFullscreen(); } catch (e) { /* not available on iPhone */ }
  try { if (on) await screen.orientation.lock("landscape"); } catch (e) { /* idem */ }
  if (!on) { try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { } try { screen.orientation.unlock(); } catch (e) { } }
}
$("#vrbtn").onclick = () => setVR(!VR.on); $("#vrx").onclick = () => setVR(false);

// ---------------------------------------------------------------- rendering
const inside = () => act >= 0 && p >= .58;
function placeWorldCam(c, vc) {
  const on = c.i === act, k = on ? lerp(.3, 1, smooth((p - .55) / .45)) : .3;
  V.copy(vc.position).sub(c.E).applyAxisAngle(Y, c.a + c.exit).multiplyScalar(k);
  if (!(on && p > .58)) V.clampLength(0, .8);
  if (on) { const e = smooth((p - .6) / .4), W = cy + c.a + c.exit, R = .2; V.x -= Math.sin(W) * R * e; V.z += R * (1 - Math.cos(W)) * e; }   // neck pivot
  c.cam.position.set(0, EYE, 0).add(V);
  // seen from the room, a window frames a wider, slightly raised view of its landscape; it becomes a true view as you step in
  const pre = on ? 1 - smooth((p - .08) / .5) : 1;
  c.cam.quaternion.copy(Qy.setFromAxisAngle(Y, c.a + c.exit)).multiply(vc.quaternion).multiply(Qx.setFromAxisAngle(X, .1 * pre));
  const fov = vc.fov * (1 + .45 * pre);
  if (c.cam.fov !== fov || c.cam.aspect !== vc.aspect) { c.cam.fov = fov; c.cam.aspect = vc.aspect; c.cam.updateProjectionMatrix(); }
  c.cam.updateMatrixWorld();
}
function renderAll(vc, aspect) {
  renderer.clear(true, true, true);
  if (!inside()) {
    if (AR.on) fitVideo(aspect);
    renderer.render(room.scene, vc);
    for (const c of cards) {
      if (!c.visible) continue;
      placeWorldCam(c, vc); c.world.setStencil(c.ref);
      renderer.clearDepth(); renderer.render(c.world.scene, c.cam);
    }
  } else {
    const c = cards[act]; placeWorldCam(c, vc); c.world.setStencil(0); renderer.render(c.world.scene, c.cam);
  }
}
function renderVR() {
  const W = innerWidth, H = innerHeight, pr = renderer.getPixelRatio(), hw = Math.floor(W / 2);
  if (rtE.width !== hw * pr || rtE.height !== H * pr) rtE.setSize(hw * pr, H * pr);
  eyeCam.aspect = hw / H; eyeCam.fov = 80 + 12 * smooth(p); eyeCam.updateProjectionMatrix(); cam.updateMatrixWorld();
  for (let k = 0; k < 2; k++) {
    eyeCam.quaternion.copy(cam.quaternion); eyeCam.position.copy(cam.position).add(V.set(k ? .032 : -.032, 0, 0).applyQuaternion(cam.quaternion)); eyeCam.updateMatrixWorld();
    renderer.setRenderTarget(rtE); renderAll(eyeCam, hw / H);
    renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setViewport(k * hw, 0, hw, H); renderer.setScissor(k * hw, 0, hw, H);
    renderer.render(dScene, dCam); renderer.setScissorTest(false);
  }
  renderer.setViewport(0, 0, W, H);
}

// ---------------------------------------------------------------- HUD
function hud() {
  const m = act < 0 ? "room" : p > .9 ? "in" : "mv"; if (m === mode) return; mode = m;
  $("#top").classList.toggle("off", m !== "room"); $("#brand").style.opacity = m === "room" ? 1 : 0;
  $("#back").classList.toggle("on", m !== "room"); $("#cta").classList.toggle("on", m === "in");
  if (m === "in") { const d = cards[act].dest; $("#cta").innerHTML = icon("calendarCheck", 18) + "<span>€" + d.price + "</span>"; $("#cta").setAttribute("aria-label", "Book " + d.name); }
}

// ---------------------------------------------------------------- frame
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; env.time.value = t;
  if (dir) { p += dir * dt / 1.9; if (p >= 1) { p = 1; dir = 0; } if (p <= 0) { p = 0; dir = 0; act = -1; } }

  // cards float on an arc in front of you
  const C = ROOM.card;
  cards.forEach((c, i) => {
    if (act < 0) c.a += (c.ta - c.a) * .06;
    c.lift += ((i === tgt && act < 0 ? 1 : 0) - c.lift) * .12;
    const r = C.r - .18 * c.lift;
    c.g.position.set(Math.sin(c.a) * r, Math.sin(t * .9 + i * 1.7) * .02 + .03 * c.lift, -Math.cos(c.a) * r); c.g.rotation.y = -c.a;
    c.E.set(Math.sin(c.a) * (C.r + .6), EYE, -Math.cos(c.a) * (C.r + .6));
  });

  // where you look
  kk += ((p >= .999 ? 1.3 : .7) - kk) * .04;
  const ty = by + sensors.yaw - mx * kk, tp = clamp(bp + sensors.pitch - my * .8, -1.15, 1.15);
  cy += wrap(ty - cy) * .14; cp += (tp - cp) * .14;
  if (Math.abs(wrap(cy - pcy)) + Math.abs(cp - pcp) > .025) lastMove = performance.now(); pcy = cy; pcp = cp;
  cam.rotation.set(cp, cy, 0);
  // the head turns around the neck: the eyes move a little, so near things shift against far ones
  const Rn = .3; Hs.set(-Math.sin(cy) * Rn, EYE, Rn * (1 - Math.cos(cy)));
  if (act >= 0) {   // walk into the window: leave along your gaze, arrive square to the card
    const c = cards[act], e = smooth(p), u = 1 - e, dd = Hs.distanceTo(c.E), f0 = c.f0;
    P1.set(-Math.sin(f0), 0, -Math.cos(f0)).multiplyScalar(dd * .35).add(Hs); P2.set(-Math.sin(c.a), 0, Math.cos(c.a)).multiplyScalar(dd * .35).add(c.E);
    cam.position.set(0, 0, 0).addScaledVector(Hs, u * u * u).addScaledVector(P1, 3 * u * u * e).addScaledVector(P2, 3 * u * e * e).addScaledVector(c.E, e * e * e);
  } else cam.position.copy(Hs);
  const portrait = cam.aspect < 1;
  const fov = (portrait ? 78 : 62) + (portrait ? 14 : 16) * smooth(p);
  if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  cam.updateMatrixWorld();
  env.px.value = innerHeight * renderer.getPixelRatio() * .5 / Math.tan(cam.fov * PI / 360);

  tgt = -1; if (act < 0) { let b = .32; cards.forEach((c, i) => { const d = Math.abs(wrap(cy + c.a)); if (d < b) { b = d; tgt = i; } }); }
  if (tgt !== lastTgt) { if (tgt >= 0) sfx("tick"); lastTgt = tgt; tgtSince = performance.now(); }

  const look = clamp((-cp - .5) / .35), fade = smooth((p - .82) / .18);
  const pk = portrait ? 2.1 : (Math.min(innerWidth, innerHeight) < 700 ? 2.9 : 1.25);
  const hf = Math.atan(Math.tan(cam.fov * PI / 360) * cam.aspect);
  cards.forEach((c, i) => {
    const on = i === act;
    c.visible = on || act < 0 && Math.abs(wrap(cy + c.a)) < hf + .55;
    c.g.visible = act < 0 || on;                               // stepping into one window: the others step aside
    c.world.setFull(on && p > .15);
    c.win.scale.setScalar(on ? 1 + 6 * smooth((p - .3) / .25) : 1);
    c.frame.visible = c.label.visible = !on || p < .3;
    c.fm.opacity = i === tgt ? .95 : .55;
    // footsteps from you to the card you are looking at
    if (i === tgt && act < 0) {
      const q = c.g.worldToLocal(V.copy(cam.position)), L2 = Math.hypot(q.x, q.z) || 1, dx = -q.x / L2, dz = -q.z / L2, th = Math.atan2(-dx, -dz);
      c.steps.forEach((f) => { const u = f.userData; f.position.set(q.x + dx * u.d - dz * .08 * u.side, .015, q.z + dz * u.d + dx * .08 * u.side); f.rotation.y = th; });
    }
    c.steps.forEach((f, j) => { f.material.opacity = i === tgt && act < 0 ? look * (f.userData.txt ? .95 : .5 + .45 * Math.sin(t * 5 - j * 1.3)) : 0; });
    // inside: points of interest and the way out
    const W = c.world;
    W.poi.visible = on && p > .8;
    if (on) {
      W.exit.rotation.y = cy + c.a + c.exit;
      W.exitParts.forEach((e) => { e.m.material.opacity = fade * look * (e.txt ? .95 : .5 + .45 * Math.sin(t * 5 - e.j * 1.3)); });
      if (W.poi.visible) {
        W.poiMats.forEach((m) => (m.opacity = .95 * fade));
        c.cam.getWorldDirection(F);
        W.panels.forEach((o) => {
          o.s.getWorldPosition(V); V.sub(c.cam.position).normalize();
          const g = o.tag ? 1 : smooth((V.dot(F) - .8) / .14);
          o.s.material.opacity = fade * (o.tag ? .9 : g);
          if (o.tag) o.s.scale.set(1.2 * pk * .45, .45 * pk * .45, 1); else o.s.scale.set(2.5 * pk * (.9 + .1 * g), pk * (.9 + .1 * g), 1);
        });
      }
    } else W.exitParts.forEach((e) => (e.m.material.opacity = 0));
    if (c.visible) { placeWorldCam(c, cam); W.update(t, c.cam); }
  });

  // the windows light up the room around them
  const u = room.mat.uniforms;
  cards.forEach((c, i) => {
    if (i >= ROOM_MAX_CARDS) return;
    c.g.updateMatrixWorld(); c.g.localToWorld(u.uCardPos.value[i].set(0, C.y, 0));
    u.uCardN.value[i].set(-Math.sin(c.a), 0, Math.cos(c.a)); u.uCardR.value[i].set(Math.cos(c.a), 0, Math.sin(c.a));
    u.uCardCol.value[i].copy(c.col).multiplyScalar(.22 + .35 * c.lift);
  });

  // sound follows your gaze
  setLevels(cards.map((c, i) => (act >= 0 ? (i === act ? .2 + .8 * smooth(p) : 0) : i === tgt ? .2 : 0)));
  hud();
  if (VR.on) renderVR(); else renderAll(cam, cam.aspect);
}

// small hook for automated checks
window.__horizons = { go, back, look(yaw, pitch) { by = yaw; bp = pitch; cy = yaw; cp = pitch; }, get state() { return { act, p, dir, tgt, cy, cp }; }, get cards() { return cards; }, get room() { return room; }, setT(x) { t = x; } };

init().catch((e) => { console.error(e); $("#loader p").textContent = "Could not load the scenes (" + e.message + ")"; });
