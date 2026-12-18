import * as THREE from "three";
import { rng, TAU } from "../core/util.js";
import { softDot } from "../ui/labels.js";

// GPU particle systems: sunlit pollen and dust, embers, smoke, steam, drifting sand, falling leaves.
// Each particle's motion is a function of time computed in the vertex shader (no CPU work per frame).
const MODES = {
  motes: /* glsl */`
    p = base + vec3(sin(t * .31 * (.6 + s) + s * 11.) * .45, sin(t * .23 * (.5 + s) + s * 5.) * .3, cos(t * .27 * (.7 + s) + s * 7.) * .45);
    a = .5 + .5 * sin(t * (.8 + s) + s * 30.);`,
  dust: /* glsl */`
    p = base + vec3(sin(t * .13 * (.6 + s) + s * 11.) * .35, sin(t * .09 * (.5 + s) + s * 5.) * .25 - mod(t * .01 + s, 1.) * .2, cos(t * .11 * (.7 + s) + s * 7.) * .35);
    a = .45 + .55 * sin(t * (.5 + s) + s * 30.);`,
  embers: /* glsl */`
    float life = fract(t / uLife + s);
    p = base + vec3(sin(life * 5. + s * 20.) * .5 * life, life * uRise, cos(life * 4. + s * 13.) * .5 * life);
    a = smoothstep(0., .08, life) * (1. - life);
    vCol = mix(iCol, vec3(1., .25, .05), life);`,
  smoke: /* glsl */`
    float life = fract(t / uLife + s);
    p = base + vec3(uWind.x * life * life, life * uRise, uWind.y * life * life) + vec3(sin(life * 6. + s * 9.), 0., cos(life * 5. + s * 4.)) * .15 * uRise * life;
    a = smoothstep(0., .15, life) * (1. - life);
    sz *= .4 + life * 1.6;`,
  sand: /* glsl */`
    float life = fract(t / uLife + s);
    p = base + vec3(uWind.x, 0., uWind.y) * (life - .5) * uRise + vec3(0., abs(sin(life * 9. + s * 7.)) * .25, 0.);
    a = sin(life * 3.1416);`,
  leaves: /* glsl */`
    float life = fract(t / uLife + s);
    p = base + vec3(sin(life * 7. + s * 20.) * 1.4 + uWind.x * life * 6., -life * uRise, cos(life * 5. + s * 13.) * 1.4 + uWind.y * life * 6.);
    a = smoothstep(0., .06, life) * (1. - smoothstep(.85, 1., life));
    vSpin = t * (1.5 + s * 2.) + s * 40.;`,
};

export function particles(mode, list, ctx, o = {}) {
  const N = list.length, pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N), col = new Float32Array(N * 3);
  list.forEach((q, i) => { pos.set(q.p, i * 3); seed[i] = q.s; size[i] = q.size; col.set(q.c || o.color || [1, 1, 1], i * 3); });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("iSeed", new THREE.BufferAttribute(seed, 1));
  g.setAttribute("iSize", new THREE.BufferAttribute(size, 1));
  g.setAttribute("iCol", new THREE.BufferAttribute(col, 3));
  const leaf = mode === "leaves";
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: o.depthTest ?? true,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: ctx.time, uPx: ctx.px, uSun: { value: ctx.sunDir.clone() }, uMap: { value: softDot },
      uLife: { value: o.life ?? 6 }, uRise: { value: o.rise ?? 1 }, uWind: { value: new THREE.Vector2(...(o.wind || [0.3, 0.1])) },
      uAlpha: { value: o.alpha ?? 1 }, uScatter: { value: o.scatter ?? 0 },
    },
    defines: leaf ? { LEAF: 1 } : {},
    vertexShader: /* glsl */`
      attribute float iSeed, iSize; attribute vec3 iCol;
      uniform float uTime, uPx, uLife, uRise, uAlpha, uScatter; uniform vec2 uWind; uniform vec3 uSun;
      varying vec3 vCol; varying float vA; varying float vSpin;
      void main(){
        float t = uTime, s = iSeed, a = 1., sz = iSize; vec3 base = position, p = base; vCol = iCol; vSpin = 0.;
        ${MODES[mode]}
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.);
        vec3 V = normalize((modelMatrix * vec4(p, 1.)).xyz - cameraPosition);
        float scat = mix(1., .25 + 2.2 * pow(max(dot(V, uSun), 0.), 3.), uScatter);   // dust lights up against the sun
        vA = a * uAlpha * scat;
        gl_PointSize = max(sz * uPx / -mv.z, 1.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; varying vec3 vCol; varying float vA; varying float vSpin;
      void main(){
        vec2 q = gl_PointCoord - .5;
        #ifdef LEAF
          float cs = cos(vSpin), sn = sin(vSpin); q = mat2(cs, -sn, sn, cs) * q; q.x /= max(abs(cos(vSpin * .7)), .25);
          float r = length(q) * 2.; float ang = atan(q.y, q.x);
          float lobes = .62 + .38 * abs(cos(ang * 2.5));                     // five-pointed maple-ish leaf
          float m = 1. - smoothstep(lobes - .08, lobes, r);
          if (m < .02) discard;
          gl_FragColor = vec4(vCol * (.75 + .25 * cos(vSpin)), m * vA);
        #else
          float m = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(vCol, m * vA);
        #endif
      }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = o.order ?? 30;
  return pts;
}

/** random points helper */
export function scatter(n, seed, fn) { const R = rng(seed), out = []; for (let i = 0; i < n; i++) { const q = fn(R, i); if (q) out.push(q); } return out; }
export { TAU };
