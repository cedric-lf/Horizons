import * as THREE from "three";
import { wrap } from "./util.js";

// Phone orientation (look around) and accelerometer (a step forward / backward).
// STEP_T: sensitivity of step detection (higher = needs a firmer step).
export const STEP_T = 2.4;
const D2R = Math.PI / 180;

export function createSensors({ onStep, onNote }) {
  const st = { on: false, yaw: 0, pitch: 0, got: false };
  let g0 = null, lastStep = 0, mgx = 0, mgy = 0, mgz = 0;
  const e = new THREE.Euler(), q = new THREE.Quaternion(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.sqrt(.5), 0, 0, Math.sqrt(.5)), z = new THREE.Vector3(0, 0, 1);
  function onOri(ev) {
    if (ev.alpha == null) return; st.got = true;
    const o = (screen.orientation ? screen.orientation.angle : window.orientation || 0) * D2R;
    e.set(ev.beta * D2R, ev.alpha * D2R, -ev.gamma * D2R, "YXZ"); q.setFromEuler(e).multiply(q1).multiply(q0.setFromAxisAngle(z, -o));
    e.setFromQuaternion(q, "YXZ"); if (g0 === null) g0 = e.y; st.yaw = wrap(e.y - g0); st.pitch = e.x;
  }
  function onMotion(ev) {
    let a; const l = ev.acceleration, now = performance.now();
    if (l && l.x != null) a = Math.hypot(l.x, l.y, l.z);
    else { const g = ev.accelerationIncludingGravity; if (!g || g.x == null) return; mgx = mgx * .9 + g.x * .1; mgy = mgy * .9 + g.y * .1; mgz = mgz * .9 + g.z * .1; a = Math.hypot(g.x - mgx, g.y - mgy, g.z - mgz); }
    if (a > STEP_T && now - lastStep > 380) { lastStep = now; setTimeout(() => onStep(now), 130); }
  }
  st.available = "ontouchstart" in window && !!window.DeviceOrientationEvent;
  st.recenter = () => { g0 = null; };
  st.enable = async () => {
    if (st.on) { st.recenter(); return true; }
    let r = "granted";
    try {
      const DO = window.DeviceOrientationEvent, DM = window.DeviceMotionEvent;
      if (DM && DM.requestPermission) DM.requestPermission().catch(() => 0);
      if (DO && DO.requestPermission) r = await DO.requestPermission();
    } catch (x) { r = "error"; }
    if (r !== "granted") { onNote(top !== self ? "The gyroscope is blocked in this preview: open the page in its own tab." : "Motion access was refused. Quit Safari, reopen the page and choose “Allow”."); return false; }
    st.got = false; g0 = null; addEventListener("deviceorientation", onOri); addEventListener("devicemotion", onMotion); st.on = true;
    setTimeout(() => { if (!st.got) { st.disable(); onNote("No motion data from this device."); } }, 1500);
    return true;
  };
  st.disable = () => { removeEventListener("deviceorientation", onOri); removeEventListener("devicemotion", onMotion); st.on = false; st.yaw = st.pitch = 0; };
  return st;
}
