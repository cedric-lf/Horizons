"""Asset pipeline: turns a 360 panorama into the files a scene needs.

  python3 tools/bake.py            # all scenes
  python3 tools/bake.py dolomites  # one scene

For each scene, writes assets/scenes/<id>/:
  color.webp  2048x1024 equirect colour (upscaled + sharpened)
  sky.webp    1024x256  top half with everything that is not sky painted out (cloud drift layer)
  depth.png   512x256   log-encoded distance from the eyes, 16 bits in R (high) and G (low)
  mask.png    512x256   R water, G wind sway, B glow / flicker
  meta.json   average colour, depth encoding

Depth comes from tools/depth360.py (Depth Anything V2 small, ONNX). Download the
model once (see README) and pass its path with --model if it is not in models/.
"""
import sys, os, json, math, subprocess, argparse
import numpy as np, cv2

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "source")            # original panoramas
OUT = os.path.join(ROOT, "assets", "scenes")
DMIN, DMAX = 0.25, 1000.0                       # depth encoding range (m)

# ---- per-scene authoring (all coordinates are normalised u,v of the equirect) ----
SCENES = {
 "living-room": dict(src="salon.png", depth=dict(ceiling=4.6, far=80), sky=False,
   glow=[("rect", .272, .497, .328, .552, 1.0), ("disc", .075, .500, .018, .9), ("disc", .91, .495, .010, .8), ("disc", .665, .432, .012, .7)]),
 "dolomites": dict(src="dolomites.png",
   water=[[(0, .497), (.06, .497), (.13, .50), (.22, .505), (.28, .515), (.305, .535), (.30, .555), (.26, .575), (.18, .59), (.10, .595), (.03, .59), (0, .585)],
          [(.985, .523), (1, .52), (1, .56), (.985, .556)]],
   water_not_gravel=True),
 "algarve": dict(src="algarve.png",
   water=[[(0, .395), (.40, .398), (.55, .40), (.555, .43), (.53, .47), (.545, .50), (.53, .52), (.47, .55), (.42, .60), (.39, .68), (.33, .70), (.22, .69), (.13, .675), (.08, .64), (.04, .60), (0, .58)]],
   water_cut=[[(0, .355), (.09, .36), (.145, .40), (.14, .455), (.11, .50), (.06, .50), (0, .49)],
              [(.155, .40), (.20, .40), (.21, .44), (.17, .455), (.16, .45)]],
   sway=[("rect", .67, .52, .79, .67, .55, "green"), ("rect", .86, .27, .98, .37, .45, "green"), ("rect", .40, .56, .69, .73, .35, "green")]),
 "arashiyama": dict(src="arashiyama.png", sky=False,
   water=[[(.25, .555), (.33, .553), (.40, .555), (.43, .57), (.42, .62), (.40, .65), (.35, .67), (.29, .655), (.26, .63), (.245, .60)]],
   sway=[("rect", 0, 0, .43, .39, .8, "leaf"), ("rect", .70, 0, 1, .56, .55, "any"), ("rect", .55, .15, .76, .47, .5, "leaf")],
   glow=[("disc", .067, .452, .014, .9), ("disc", .148, .482, .008, .7), ("disc", .435, .522, .009, .8), ("disc", .675, .482, .009, .8)]),
 "merzouga": dict(src="merzouga.png",
   inpaint=[("dark", .068, .395, .165, .452, (.4185, .4445))],        # the static camels: an animated caravan replaces them
   glow=[("disc", .502, .545, .013, 1.0)] + [("disc", u, v, .0055, .75) for u, v in
         [(.36, .52), (.43, .515), (.452, .535), (.505, .51), (.545, .537), (.565, .515), (.582, .547), (.648, .527)]]),
}

ap = argparse.ArgumentParser(); ap.add_argument("ids", nargs="*"); ap.add_argument("--model", default=os.path.join(ROOT, "models", "da_s.onnx"))
ap.add_argument("--work", default=os.path.join(ROOT, ".work"))
a = ap.parse_args()
os.makedirs(a.work, exist_ok=True)

def poly_mask(polys, w, h):
    m = np.zeros((h, w), np.uint8)
    for p in polys:
        cv2.fillPoly(m, [np.array([(x * w, y * h) for x, y in p], np.int32)], 255, cv2.LINE_AA)
    return m

def shape_mask(shapes, w, h, img=None):
    out = np.zeros((h, w), np.float32)
    for s in shapes:
        m = np.zeros((h, w), np.float32)
        if s[0] == "rect":
            _, u0, v0, u1, v1, k = s[:6]
            m[int(v0 * h):int(v1 * h), int(u0 * w):int(u1 * w)] = k
            m = cv2.GaussianBlur(m, (0, 0), w / 300)
            if len(s) > 6 and img is not None and s[6] != "any":
                hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV).astype(np.float32)
                if s[6] == "green": m *= np.clip((hsv[..., 1] - 50) / 60, 0, 1) * ((hsv[..., 0] > 18) & (hsv[..., 0] < 90))
                if s[6] == "leaf":  m *= np.clip((hsv[..., 1] - 45) / 60, 0, 1)
        else:
            _, u, v, r, k = s
            yy, xx = np.mgrid[0:h, 0:w]
            d = np.hypot((xx + .5) / w - u, ((yy + .5) / h - v) * .5)
            m = k * np.clip(1 - d / r, 0, 1) ** 1.5
        out = np.maximum(out, m)
    return out

def bake(sid, cfg):
    print("==", sid)
    od = os.path.join(OUT, sid); os.makedirs(od, exist_ok=True)
    src = cv2.imread(os.path.join(SRC, cfg["src"]), cv2.IMREAD_COLOR)
    H0, W0 = src.shape[:2]
    # --- optional inpainting (removed objects) on the source
    for kind, u0, v0, u1, v1, (ra, rb) in cfg.get("inpaint", []):
        # dark silhouettes above a ridge line going from (u0, ra) to (u1, rb)
        x0, y0, x1, y1 = int(u0 * W0), int(v0 * H0), int(u1 * W0), int(v1 * H0)
        g = cv2.cvtColor(src, cv2.COLOR_BGR2GRAY).astype(np.float32)
        yy, xx = np.mgrid[0:H0, 0:W0]
        ridge = (ra + (rb - ra) * (xx / W0 - u0) / (u1 - u0)) * H0
        box = (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)
        above = box & (yy < ridge - 1)
        ref = np.percentile(g[above], 75)
        m = ((above & (g < ref * .86)) | (box & (yy < ridge + 3) & (g < 92))).astype(np.uint8) * 255
        n, lab, st, _ = cv2.connectedComponentsWithStats(m)
        keep = [k for k in range(1, n) if st[k, 2] < W0 * .03 and st[k, 3] > H0 * .006]   # compact silhouettes only
        m = np.isin(lab, keep).astype(np.uint8) * 255
        m = cv2.dilate(m, np.ones((3, 3), np.uint8), iterations=3)
        m[~box | (yy > ridge + 3)] = 0
        # fill each masked run of a row by interpolating between its clean neighbours (the sky is a vertical gradient)
        out = src.astype(np.float32)
        for y in np.where(m.any(1))[0]:
            row = m[y] > 0; xs = np.where(row)[0]
            runs = np.split(xs, np.where(np.diff(xs) > 1)[0] + 1)
            for r in runs:
                l, h = r[0], min(r[-1] + 2, W0 - 1)
                # the ridge falls to the right, so the clean pixel on the right of a run is sky
                out[y, l:h + 1] = out[y, h:h + 4].mean(0)
        src = np.clip(out + np.random.default_rng(1).normal(0, 1.2, out.shape) * (m[..., None] > 0), 0, 255).astype(np.uint8)
    clean = os.path.join(a.work, sid + "_src.png"); cv2.imwrite(clean, src)
    # --- depth
    dp = os.path.join(a.work, sid)
    if not os.path.exists(dp + "_depth.png") or os.path.getmtime(dp + "_depth.png") < os.path.getmtime(clean) - 5:
        args = [sys.executable, os.path.join(ROOT, "tools", "depth360.py"), clean, dp, "--model", a.model]
        dc = cfg.get("depth", {})
        if "ceiling" in dc: args += ["--ceiling", str(dc["ceiling"])]
        if "far" in dc: args += ["--far", str(dc["far"])]
        subprocess.run(args, check=True)
    depth = cv2.imread(dp + "_depth.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 64.0   # 1024x512 metres
    far = cfg.get("depth", {}).get("far", 800)
    # --- colour 2048x1024
    col = cv2.resize(src, (2048, 1024), interpolation=cv2.INTER_LANCZOS4)
    blur = cv2.GaussianBlur(col, (0, 0), 1.4); col = cv2.addWeighted(col, 1.55, blur, -.55, 0)
    cv2.imwrite(os.path.join(od, "color.webp"), col, [cv2.IMWRITE_WEBP_QUALITY, 90])
    # --- depth.bin 512x256
    d = cv2.resize(depth, (512, 256), interpolation=cv2.INTER_AREA)
    enc = np.clip(np.log(np.clip(d, DMIN, DMAX) / DMIN) / math.log(DMAX / DMIN), 0, 1)
    q = (enc * 65535 + .5).astype(np.uint16)          # 16 bits split over two channels of a PNG: R = high byte, G = low byte
    cv2.imwrite(os.path.join(od, "depth.png"), np.stack([np.zeros_like(q, np.uint8), (q & 255).astype(np.uint8), (q >> 8).astype(np.uint8)], -1))
    if os.path.exists(os.path.join(od, "depth.bin")): os.remove(os.path.join(od, "depth.bin"))
    # --- masks 512x256
    small = cv2.resize(src, (512, 256), interpolation=cv2.INTER_AREA)
    R = np.zeros((256, 512), np.float32)
    if cfg.get("water"):
        R = poly_mask(cfg["water"], 512, 256).astype(np.float32) / 255
        if cfg.get("water_cut"): R *= 1 - poly_mask(cfg["water_cut"], 512, 256) / 255.0
        if cfg.get("water_not_gravel"):
            hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV).astype(np.float32)
            R *= 1 - ((hsv[..., 1] < 45) & (hsv[..., 2] > 140))
        R = cv2.GaussianBlur(R, (0, 0), 1.2)
    G = shape_mask(cfg.get("sway", []), 512, 256, small)
    B = shape_mask(cfg.get("glow", []), 512, 256)
    if cfg.get("sky", True):  # where the sky is, the depth is at the far plane
        pass
    m = np.stack([B, G, R], -1)  # BGR order for cv2 -> R=water G=sway B=glow
    cv2.imwrite(os.path.join(od, "mask.png"), (np.clip(m, 0, 1) * 255).astype(np.uint8))
    # --- sky layer (clouds drift): paint out everything that is not sky, and the sun
    meta = dict(depth=dict(w=512, h=256, min=DMIN, max=DMAX), far=far)
    if cfg.get("sky", True):
        s = cv2.resize(src, (1024, 512), interpolation=cv2.INTER_AREA)
        sky = (depth >= far * .9).astype(np.uint8)
        lum = cv2.cvtColor(s, cv2.COLOR_BGR2GRAY)
        sun = ((lum > 238) & (sky > 0)).astype(np.uint8)
        sun = cv2.dilate(sun, np.ones((3, 3), np.uint8), iterations=6)
        hole = ((sky == 0) | (sun > 0)).astype(np.uint8)
        hole[256:] = 1
        lo = cv2.resize(s, (256, 128), interpolation=cv2.INTER_AREA)
        hl = cv2.resize(hole * 255, (256, 128), interpolation=cv2.INTER_NEAREST)
        hl = cv2.dilate(hl, np.ones((3, 3), np.uint8))
        fill = cv2.resize(cv2.inpaint(lo, hl, 9, cv2.INPAINT_TELEA), (1024, 512), interpolation=cv2.INTER_CUBIC)
        out = np.where(cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 2)[..., None] > .5, fill, s)
        cv2.imwrite(os.path.join(od, "sky.webp"), out[:256], [cv2.IMWRITE_WEBP_QUALITY, 85])
        meta["sky"] = True
    meta["avg"] = [round(float(x) / 255, 3) for x in cv2.mean(cv2.resize(src, (64, 32))[8:24])[2::-1]]
    json.dump(meta, open(os.path.join(od, "meta.json"), "w"))
    print("  ok", {f: os.path.getsize(os.path.join(od, f)) // 1024 for f in os.listdir(od)})

for sid in (a.ids or SCENES.keys()):
    bake(sid, SCENES[sid])
