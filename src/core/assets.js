import * as THREE from "three";

const texLoader = new THREE.TextureLoader();

function loadImage(url) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = rej; im.src = url; });
}
function pixels(img, w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" }); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
function texture(img, srgb = false) { // raw sRGB values: the pano shader outputs them untouched
  const t = new THREE.Texture(img);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8; t.generateMipmaps = true; t.flipY = false; t.needsUpdate = true;
  return t;
}

/**
 * Loads everything a scene needs from assets/scenes/<id>/ (see tools/bake.py).
 * Returns colour texture, optional sky drift texture, metric depth grid,
 * an RGBA "aux" texture (R water, G sway, B glow, A sky drift weight),
 * and small CPU copies of colour and masks for placing effects.
 */
export async function loadScene(id, base = "assets/scenes/") {
  const dir = base + id + "/";
  const meta = await (await fetch(dir + "meta.json")).json();
  const [colorImg, maskImg, depthImg, skyImg] = await Promise.all([
    loadImage(dir + "color.webp"), loadImage(dir + "mask.png"), loadImage(dir + "depth.png"),
    meta.sky ? loadImage(dir + "sky.webp") : Promise.resolve(null),
  ]);
  const { w, h, min, max } = meta.depth;
  const raw = pixels(depthImg, w, h), depth = new Float32Array(w * h), L = Math.log(max / min);   // 16 bits: R high, G low
  for (let i = 0; i < w * h; i++) depth[i] = min * Math.exp(((raw[i * 4] * 256 + raw[i * 4 + 1]) / 65535) * L);

  const mask = pixels(maskImg, w, h), col = pixels(colorImg, w, h);
  const aux = new Uint8Array(w * h * 4), far = meta.far * 0.9;
  const isSky = (x, y) => depth[y * w + ((x + w) % w)] >= far;
  for (let y = 0; y < h; y++) {
    const el = (0.5 - (y + 0.5) / h) * 180, fade = Math.min(1, Math.max(0, (el - 3) / 9));
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let s = 0;
      if (meta.sky && fade > 0 && isSky(x, y)) {           // eroded sky region, far from silhouettes
        s = 1;
        for (let dy = -2; dy <= 2 && s; dy++) for (let dx = -2; dx <= 2; dx++) if (!isSky(x + dx, Math.min(h - 1, Math.max(0, y + dy)))) { s = 0; break; }
      }
      aux[i * 4] = mask[i * 4]; aux[i * 4 + 1] = mask[i * 4 + 1]; aux[i * 4 + 2] = mask[i * 4 + 2]; aux[i * 4 + 3] = s * fade * 255;
    }
  }
  // where the photo shows sky: lets the rebuilt surface step back at silhouettes, so things passing behind a crest show
  const skyFlag = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) skyFlag[i] = depth[i] >= far ? 255 : 0;
  const skyTex = new THREE.DataTexture(skyFlag, w, h, THREE.RedFormat);
  skyTex.wrapS = THREE.RepeatWrapping; skyTex.minFilter = skyTex.magFilter = THREE.LinearFilter; skyTex.needsUpdate = true;
  const auxTex = new THREE.DataTexture(aux, w, h, THREE.RGBAFormat);
  auxTex.wrapS = THREE.RepeatWrapping; auxTex.minFilter = THREE.LinearFilter; auxTex.magFilter = THREE.LinearFilter; auxTex.needsUpdate = true;

  const s = {
    id, meta, w, h, depth, mask, col, aux,
    color: texture(colorImg), sky: skyImg ? texture(skyImg) : null, auxTex, skyTex,
    /** bilinear metric depth at (u,v) */
    depthAt(u, v) {
      const fx = (((u % 1) + 1) % 1) * w - 0.5, fy = Math.min(h - 1.001, Math.max(0, v * h - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const X0 = (x0 + w) % w, X1 = (x0 + 1) % w;
      const a = depth[y0 * w + X0], b = depth[y0 * w + X1], c = depth[(y0 + 1) * w + X0], e = depth[(y0 + 1) * w + X1];
      // interpolate in inverse depth: keeps silhouettes stable
      const inv = (1 / a) * (1 - tx) * (1 - ty) + (1 / b) * tx * (1 - ty) + (1 / c) * (1 - tx) * ty + (1 / e) * tx * ty;
      return 1 / inv;
    },
    colorAt(u, v) { const x = Math.floor((((u % 1) + 1) % 1) * w), y = Math.min(h - 1, Math.floor(v * h)), i = (y * w + x) * 4; return [col[i] / 255, col[i + 1] / 255, col[i + 2] / 255]; },
    maskAt(u, v, ch) { const x = Math.floor((((u % 1) + 1) % 1) * w), y = Math.min(h - 1, Math.floor(v * h)); return mask[(y * w + x) * 4 + ch] / 255; },
  };
  return s;
}
