import * as THREE from "three";
import { canvasTex } from "../core/util.js";
import { iconImage } from "./icons.js";

const FONT = "-apple-system, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif";
const GLASS = "rgba(14,18,26,.82)", EDGE = "rgba(255,255,255,.42)";

/** glass panel describing a point of interest */
export function poiPanel(o) {
  return canvasTex(720, 290, (c, w, h) => {
    c.fillStyle = GLASS; c.beginPath(); c.roundRect(6, 6, w - 12, h - 12, 56); c.fill(); c.strokeStyle = EDGE; c.lineWidth = 3; c.stroke();
    c.fillStyle = o.col; c.beginPath(); c.arc(70, 82, 16, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,.75)"; c.font = `600 32px ${FONT}`; c.fillText(o.kind.toUpperCase(), 104, 94);
    c.fillStyle = "#fff"; let fz = 60; do { c.font = `700 ${fz}px ${FONT}`; fz -= 2; } while (c.measureText(o.t).width > 620 && fz > 28); c.fillText(o.t, 50, 172);
    c.fillStyle = "rgba(255,255,255,.85)"; c.font = `500 38px ${FONT}`; c.fillText(o.s, 50, 238);
  });
}

/** small pill ("Start") */
export function tagTex(txt, col) {
  return canvasTex(256, 96, (c, w) => {
    c.fillStyle = GLASS; c.beginPath(); c.roundRect(4, 16, w - 8, 64, 32); c.fill();
    c.fillStyle = col; c.font = `600 34px ${FONT}`; c.textAlign = "center"; c.fillText(txt, w / 2, 60);
  });
}

/** text written on the floor */
export function floorText(s) {
  return canvasTex(640, 144, (c, w, h) => {
    c.fillStyle = "rgba(14,18,26,.72)"; c.beginPath(); c.roundRect(4, 20, w - 8, h - 40, 52); c.fill(); c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 3; c.stroke();
    c.fillStyle = "#fff"; c.font = `600 44px ${FONT}`; c.textAlign = "center"; c.fillText(s, w / 2, h / 2 + 15);
  });
}

/** left / right foot, white outline icon only */
export function footTex(side) {
  const c = document.createElement("canvas"); c.width = 128; c.height = 256;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const im = iconImage(side < 0 ? "footL" : "footR", { viewBox: side < 0 ? "2 1 9 18" : "13 5 9 18", w: 128, h: 256, stroke: 2 });
  im.onload = () => { c.getContext("2d").drawImage(im, 0, 0, 128, 256); t.needsUpdate = true; };
  return t;
}

/** card label: name, country, price and an optional match score */
export function drawCardLabel(canvas, d, pct) {
  const x = canvas.getContext("2d"), w = canvas.width, h = canvas.height; x.clearRect(0, 0, w, h);
  x.fillStyle = GLASS; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 70); x.fill(); x.strokeStyle = "rgba(255,255,255,.38)"; x.lineWidth = 3; x.stroke();
  x.fillStyle = "#fff"; x.font = `700 52px ${FONT}`; x.fillText(d.name, 50, 92);
  x.fillStyle = "rgba(255,255,255,.85)"; x.font = `500 32px ${FONT}`; x.fillText(`${d.country} · from €${d.price}`, 50, 145);
  if (pct != null) {
    x.fillStyle = "#7dffb4"; x.beginPath(); x.roundRect(w - 190, 52, 140, 64, 32); x.fill();
    x.fillStyle = "#12351f"; x.font = `700 34px ${FONT}`; x.textAlign = "center"; x.fillText(pct + " %", w - 120, 96); x.textAlign = "left";
  }
}

/** alpha ramp used to fade the end of a track */
export const fadeTex = canvasTex(256, 4, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "#fff"); g.addColorStop(.75, "#fff"); g.addColorStop(1, "#000"); c.fillStyle = g; c.fillRect(0, 0, w, h);
});
export const softDot = canvasTex(64, 64, (c) => {
  const r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.4, "rgba(255,255,255,.35)"); r.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = r; c.fillRect(0, 0, 64, 64);
});
