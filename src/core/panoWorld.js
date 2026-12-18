import * as THREE from "three";
import { TAU, EYE, GLSL_NOISE } from "./util.js";

/**
 * A 360 photo rebuilt in 3D: every vertex of an equirect grid is pushed out to the
 * distance estimated for that pixel, so the scene has real parallax.
 * The shader animates water, wind-swept foliage, flickering lights, drifting clouds and stars.
 */
export function buildPanoMesh(S, { nx = 320, ny = 160, u0 = 0.5, maxDist = 900 } = {}) {
  const n = (nx + 1) * (ny + 1);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), sway = new Float32Array(n);
  let k = 0;
  for (let j = 0; j <= ny; j++) {
    // denser rows near the horizon, where the detail is
    const t = j / ny, v = 0.5 + Math.sign(t - 0.5) * Math.pow(Math.abs(2 * t - 1), 1.35) * 0.5;
    const lat = (0.5 - v) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i <= nx; i++, k++) {
      const u = i / nx, lon = (u - u0) * TAU;
      const d = Math.min(S.depthAt(u, v), maxDist);
      pos[k * 3] = cl * Math.sin(lon) * d; pos[k * 3 + 1] = EYE + sl * d; pos[k * 3 + 2] = -cl * Math.cos(lon) * d;
      uv[k * 2] = u; uv[k * 2 + 1] = v;
      sway[k] = S.maskAt(u, v, 1);
    }
  }
  const idx = new Uint32Array(nx * ny * 6); let q = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("aSway", new THREE.BufferAttribute(sway, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, EYE, 0), maxDist * 1.1);
  return g;
}

/** u0: which column of the panorama faces -Z */
export function panoDirection(u, v, u0, out = new THREE.Vector3()) {
  const lon = (u - u0) * TAU, lat = (0.5 - v) * Math.PI, c = Math.cos(lat);
  return out.set(c * Math.sin(lon), Math.sin(lat), -c * Math.cos(lon));
}
/** 3D point of the panorama surface at (u,v) */
export function panoPoint(S, u, v, u0, out = new THREE.Vector3()) {
  panoDirection(u, v, u0, out).multiplyScalar(S.depthAt(u, v)); out.y += EYE; return out;
}

export const ROOM_MAX_CARDS = 4;

export function panoMaterial(S, o = {}) {
  const u0 = o.u0 ?? 0.5;
  const sunDir = o.sun ? panoDirection(o.sun[0], o.sun[1], u0) : new THREE.Vector3(0, 1, 0);
  const uniforms = {
    uColor: { value: S.color }, uAux: { value: S.auxTex }, uSkyFlag: { value: S.skyTex }, uSky: { value: S.sky || S.color },
    uTime: { value: 0 }, uHasSky: { value: S.sky ? 1 : 0 }, uDrift: { value: o.drift ?? 0.0008 },
    uSunDir: { value: sunDir }, uSwayAmp: { value: o.sway ?? 0.004 }, uGlowAmp: { value: o.glow ?? 1 },
    uStars: { value: o.stars ?? 0 }, uSharpen: { value: o.sharpen ?? 0.55 }, uWater: { value: o.water ?? 1 }, uExposure: { value: 1 },
    uEye: { value: new THREE.Vector3(0, EYE, 0) },
  };
  const defines = {};
  if (o.room) {
    defines.ROOM = 1;
    uniforms.uCardPos = { value: Array.from({ length: ROOM_MAX_CARDS }, () => new THREE.Vector3(0, -99, 0)) };
    uniforms.uCardN = { value: Array.from({ length: ROOM_MAX_CARDS }, () => new THREE.Vector3(0, 0, 1)) };
    uniforms.uCardCol = { value: Array.from({ length: ROOM_MAX_CARDS }, () => new THREE.Vector3()) };
    uniforms.uCardR = { value: Array.from({ length: ROOM_MAX_CARDS }, () => new THREE.Vector3(1, 0, 0)) };
    uniforms.uCardHalf = { value: new THREE.Vector2(.5, .8) };
    uniforms.uPaneC = { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, -99, 0)) };
    uniforms.uPaneR = { value: Array.from({ length: 4 }, () => new THREE.Vector3(1, 0, 0)) };
    uniforms.uPaneU = { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, 1, 0)) };
    uniforms.uPaneH = { value: Array.from({ length: 4 }, () => new THREE.Vector2(0, 0)) };
    uniforms.uSunK = { value: o.sunK ?? .32 };
  }
  return new THREE.ShaderMaterial({
    defines, uniforms, side: THREE.DoubleSide, depthWrite: true,
    vertexShader: /* glsl */`
      uniform float uTime, uSwayAmp; uniform vec3 uEye;
      attribute float aSway;
      varying vec2 vUv; varying vec3 vDir; varying vec3 vWorld; varying float vDist;
      void main(){
        vUv = uv; vec3 p = position; vec3 d = p - uEye; float dist = length(d);
        if (aSway > 0.01) {
          vec3 t = normalize(cross(vec3(0., 1., 0.), d / dist) + 1e-5);
          float ph = uv.x * 47. + uv.y * 31.;
          float w = sin(uTime * 1.2 + ph) * .55 + sin(uTime * 2.7 + ph * 1.9) * .25 + sin(uTime * .45 + ph * .2) * .6;
          p += t * aSway * uSwayAmp * min(dist, 40.) * w * (.35 + .65 * clamp((p.y - .3) / 6., 0., 1.));
        }
        vDist = dist; vDir = d / dist;
        vec4 wp = modelMatrix * vec4(p, 1.); vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uColor, uAux, uSky, uSkyFlag;
      uniform float uTime, uHasSky, uDrift, uGlowAmp, uStars, uWater, uExposure, uSharpen;
      uniform vec3 uSunDir;
      varying vec2 vUv; varying vec3 vDir; varying vec3 vWorld; varying float vDist;
      ${GLSL_NOISE}
      #ifdef ROOM
      uniform vec3 uCardPos[${ROOM_MAX_CARDS}], uCardN[${ROOM_MAX_CARDS}], uCardCol[${ROOM_MAX_CARDS}], uCardR[${ROOM_MAX_CARDS}];
      uniform vec2 uCardHalf; uniform vec3 uPaneC[4], uPaneR[4], uPaneU[4]; uniform vec2 uPaneH[4]; uniform float uSunK;
      // soft hit of the ray P + s*D with a rectangle (centre C, axes R and U, half sizes H); 0..1
      float rectHit(vec3 P, vec3 D, vec3 C, vec3 R, vec3 U, vec2 H, float soft){
        vec3 N = cross(R, U); float dn = dot(D, N); if (abs(dn) < 1e-4) return 0.;
        float s = dot(C - P, N) / dn; if (s < .02) return 0.;
        vec3 q = P + D * s - C; vec2 l = vec2(dot(q, R), dot(q, U));
        vec2 e = smoothstep(H + soft, H - soft, abs(l)); return e.x * e.y;
      }
      #endif
      vec3 skyDetail(vec2 su){ return texture(uSky, su).rgb - texture(uSky, su, 4.).rgb; }
      void main(){
        vec4 aux = texture(uAux, vUv);
        vec2 uv = vUv;
        float wa = aux.r * uWater;
        if (wa > .01) {   // ripples: small animated refraction of the photo
          vec2 q = vUv * vec2(1400., 700.);
          float n1 = vnoise(q * vec2(.35, 1.7) + vec2(uTime * .7, uTime * .2));
          float n2 = vnoise(q * vec2(.6, 2.9) - vec2(uTime * .45, -uTime * .35));
          uv += (vec2(n1, n2) - .5) * vec2(.0011, .0019) * wa;
        }
        vec3 c = texture(uColor, uv).rgb;
        c += (c - texture(uColor, uv, 1.2).rgb) * uSharpen;   // the photos are soft once magnified
        float nad = smoothstep(-.88, -.97, vDir.y);              // the photo is smeared under the viewer: blend it out
        if (nad > 0.) c = mix(c, texture(uColor, vec2(vUv.x, .97), 5.).rgb, nad);
        if (uHasSky > .5 && aux.a > .01) {   // drifting clouds: only the cloud detail moves, the glow of the sky stays
          vec2 su = vec2(vUv.x, vUv.y * 2.);
          vec2 off = vec2(uTime * uDrift, 0.);
          vec2 warp = (vec2(vnoise(su * vec2(6., 3.) + uTime * .015), vnoise(su * vec2(6., 3.) + 7.3 - uTime * .012)) - .5) * .003;
          float sunm = smoothstep(.975, .995, dot(vDir, uSunDir));
          c += (skyDetail(su - off + warp) - skyDetail(su)) * aux.a * (1. - sunm);
        }
        if (wa > .01) {   // sun glints on the water
          vec3 r = vec3(vDir.x, -vDir.y, vDir.z);
          float s = pow(max(dot(r, uSunDir), 0.), 18.);
          vec2 q = vUv * vec2(2600., 1300.);
          float sp = pow(vnoise(q + vec2(uTime * 1.7, -uTime)) * vnoise(q * 1.7 - uTime * 1.3), 6.) * 9.;
          c += wa * s * sp * vec3(1., .85, .6) * .8;
          c *= 1. + wa * (vnoise(vUv * vec2(300., 900.) + uTime * .5) - .5) * .08;
        }
        float gl = aux.b;
        if (gl > .01) {   // fires, lanterns and lamps flicker
          float f = vnoise(vec2(uTime * 7.3, vUv.x * 260.)) * .6 + vnoise(vec2(uTime * 13.1, vUv.y * 190. + 4.)) * .4;
          c *= 1. + gl * (f - .5) * .55 * uGlowAmp;
          c += gl * gl * f * vec3(1., .55, .22) * .07 * uGlowAmp;
        }
        if (uStars > 0. && aux.a > .01) {   // twinkling stars where the sky is dark
          float lum = dot(c, vec3(.3, .55, .15));
          vec2 g = vec2(atan(vDir.x, -vDir.z), asin(vDir.y)) * 260.;
          vec2 cell = floor(g); float h = hash12(cell);
          if (h > .992) {
            vec2 sp = cell + .2 + .6 * vec2(hash12(cell + 3.1), hash12(cell + 7.7));
            float st = smoothstep(.5, 0., length(g - sp)) * (.55 + .45 * sin(uTime * (1.5 + 3. * h) + h * 40.));
            c += st * uStars * aux.a * (1. - smoothstep(.18, .42, lum)) * vec3(.9, .95, 1.);
          }
        }
        #ifdef ROOM
        vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld))); if (dot(N, cameraPosition - vWorld) < 0.) N = -N;
        vec3 add = vec3(0.);
        for (int i = 0; i < ${ROOM_MAX_CARDS}; i++) {   // light cast by the windows onto the room
          vec3 L = uCardPos[i] - vWorld; float d = length(L); L /= d;
          float lam = max(dot(N, L), 0.) * .7 + .3;
          float face = max(dot(uCardN[i], -L), 0.);
          add += uCardCol[i] * lam * face / (1. + d * d * 1.4);
        }
        c += add * c * 1.6 + add * .05;
        // sunlight through the bay window, with the shadows of the floating windows
        float lit = 0.;
        for (int i = 0; i < 4; i++) lit = max(lit, rectHit(vWorld, uSunDir, uPaneC[i], uPaneR[i], uPaneU[i], uPaneH[i], .06));
        if (lit > 0.) {
          float sh = 0.;
          for (int i = 0; i < ${ROOM_MAX_CARDS}; i++) sh = max(sh, rectHit(vWorld, uSunDir, uCardPos[i], uCardR[i], vec3(0., 1., 0.), uCardHalf, .05 + .03 * distance(vWorld, uCardPos[i])));
          float lam = max(dot(N, uSunDir), 0.);
          c += c * vec3(1., .72, .45) * lit * lam * uSunK * (1. - sh * .85);
          c *= 1. - sh * lit * .18;
        }
        #endif
        gl_FragColor = vec4(c * uExposure, 1.);
        // sky pixels go to the back: no invisible "curtain" hangs between a crest and the sky behind it
        gl_FragDepth = texture(uSkyFlag, vUv).r > .5 ? .99999 : gl_FragCoord.z;
      }`,
  });
}
