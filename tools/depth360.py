"""Metric-ish depth for an equirectangular panorama.

Runs Depth Anything V2 (relative inverse depth) on overlapping perspective
crops, aligns each crop to a flat-ground prior (camera at eye height H over
a horizontal ground) and fuses the crops back into an equirect depth map.

usage: python3 depth360.py pano.png out_prefix [--h 1.6] [--w 1024]
writes  out_prefix_depth.png (16-bit, metres*64) and out_prefix_depth_vis.jpg
"""
import sys, math, argparse
import numpy as np, cv2, onnxruntime as ort

ap = argparse.ArgumentParser()
ap.add_argument("pano"); ap.add_argument("out")
ap.add_argument("--h", type=float, default=1.6)
ap.add_argument("--w", type=int, default=1024)
ap.add_argument("--model", default="/home/claude/models/da_s.onnx")
ap.add_argument("--far", type=float, default=800.0)
ap.add_argument("--fitmin", type=float, default=-75, help="lowest elevation used for ground fit")
ap.add_argument("--fitmax", type=float, default=-22, help="highest elevation used for ground fit")
ap.add_argument("--ceiling", type=float, default=0, help="indoor: ceiling height above the eyes (m); 0 = outdoor")
a = ap.parse_args()

N, FOV = 518, 100.0
T = math.tan(math.radians(FOV / 2))
sess = ort.InferenceSession(a.model, providers=["CPUExecutionProvider"])
src = cv2.cvtColor(cv2.imread(a.pano, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
SH, SW = src.shape[:2]
W, HH = a.w, a.w // 2

def rot(yaw, pitch):
    cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
    Rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    return Ry @ Rx  # camera -> world

def dirs_to_equi(d, w, h):
    lon = np.arctan2(d[..., 0], -d[..., 2]); lat = np.arcsin(np.clip(d[..., 1], -1, 1))
    return ((lon / (2 * math.pi) + .5) * w - .5).astype(np.float32), ((.5 - lat / math.pi) * h - .5).astype(np.float32)

# equirect direction grid at output size
uu, vv = np.meshgrid((np.arange(W) + .5) / W, (np.arange(HH) + .5) / HH)
lon = (uu - .5) * 2 * math.pi; lat = (.5 - vv) * math.pi
E = np.stack([np.cos(lat) * np.sin(lon), np.sin(lat), -np.cos(lat) * np.cos(lon)], -1)

jj, ii = np.meshgrid(np.arange(N), np.arange(N))
cx = (2 * (jj + .5) / N - 1) * T; cyy = -(2 * (ii + .5) / N - 1) * T
Dcam = np.stack([cx, cyy, -np.ones_like(cx)], -1); Dcam /= np.linalg.norm(Dcam, axis=-1, keepdims=True)
mean = np.array([.485, .456, .406], np.float32); std = np.array([.229, .224, .225], np.float32)

views = [(y, p) for p in (0, -48) for y in range(0, 360, 45)]
acc = np.zeros((HH, W)); wsum = np.zeros((HH, W))
for yaw_d, pit_d in views:
    R = rot(math.radians(-yaw_d), math.radians(pit_d))
    Dw = Dcam @ R.T
    mx, my = dirs_to_equi(Dw, SW, SH)
    crop = cv2.remap(src, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    x = ((crop.astype(np.float32) / 255 - mean) / std).transpose(2, 0, 1)[None]
    disp = sess.run(None, {sess.get_inputs()[0].name: x})[0][0].astype(np.float64)
    # ground prior: inverse depth of a flat ground seen at elevation e (< 0) is -sin(e)/H along the ray
    el = np.degrees(np.arcsin(Dw[..., 1]))
    m = (el > a.fitmin) & (el < a.fitmax)
    gfull = -Dw[..., 1] / a.h
    if a.ceiling > 0:   # indoor: fit on the floor only, the ceiling plane is applied after fusion
        d0 = None
    else:
        sky = el > 4
        d0 = np.percentile(disp[sky], 1.5) if sky.sum() > 2000 else None
    s, b = None, None
    if m.sum() > 400:
        g = gfull[m]
        dm = disp[m]
        keep = np.ones_like(g, bool)
        for _ in range(4):
            if d0 is not None:   # anchor: the far sky has zero inverse depth -> g = s*(disp-d0)
                x_ = dm[keep] - d0; s = float((x_ * g[keep]).sum() / (x_ * x_).sum()); b = -s * d0
            else:
                A = np.stack([dm[keep], np.ones(keep.sum())], 1)
                s, b = np.linalg.lstsq(A, g[keep], rcond=None)[0]
            r = np.abs(s * dm + b - g); keep = r < np.percentile(r, 70)
    crop_inv = None if s is None else (s * disp + b)
    # project crop into equirect
    Pc = E @ R  # world -> camera
    z = -Pc[..., 2]
    vis = z > 1e-3
    px = np.where(vis, Pc[..., 0] / np.maximum(z, 1e-3), 9); py = np.where(vis, Pc[..., 1] / np.maximum(z, 1e-3), 9)
    inside = vis & (np.abs(px) < T * .98) & (np.abs(py) < T * .98)
    if crop_inv is None:
        continue
    sx = ((px / T + 1) * N / 2 - .5).astype(np.float32); sy = ((-py / T + 1) * N / 2 - .5).astype(np.float32)
    samp = cv2.remap(crop_inv.astype(np.float32), sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    wgt = np.where(inside, (1 - np.maximum(np.abs(px), np.abs(py)) / T) ** 2, 0)
    acc += wgt * samp; wsum += wgt
    print(f"view yaw {yaw_d:4d} pitch {pit_d:4d}: scale {s:.4f} shift {b:.4f}", file=sys.stderr)

inv = np.where(wsum > 1e-6, acc / np.maximum(wsum, 1e-6), 0)
# below the crops (nadir) and as a floor: the flat-ground prior
ground = np.maximum(-E[..., 1], 0) / a.h
k = np.clip((-np.degrees(lat) - 62) / 18, 0, 1)
inv = inv * (1 - k) + ground * k
if a.ceiling > 0:   # a room: nothing is beyond the ceiling or the floor planes
    inv = np.maximum(inv, np.maximum(E[..., 1], 0) / a.ceiling)
    inv = np.maximum(inv, np.maximum(-E[..., 1], 0) / a.h)
# rows with no coverage (zenith): far
depth = np.where(inv > 1.0 / a.far, 1.0 / np.maximum(inv, 1e-9), a.far)
depth = np.clip(depth, .3, a.far)
# smooth the far field a little (model noise), keep near edges
depth = cv2.bilateralFilter(depth.astype(np.float32), 7, 30, 4)
cv2.imwrite(a.out + "_depth.png", np.clip(depth * 64, 0, 65535).astype(np.uint16))
vis = (255 * (1 - np.log(depth / .3) / math.log(a.far / .3))).clip(0, 255).astype(np.uint8)
cv2.imwrite(a.out + "_depth_vis.jpg", cv2.applyColorMap(vis, cv2.COLORMAP_TURBO))
print("depth stats m: p5 %.1f  p50 %.1f  p95 %.1f" % tuple(np.percentile(depth, [5, 50, 95])))
