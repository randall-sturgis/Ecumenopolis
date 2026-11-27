// Owner: P4 — the shared look: palettes and cached materials.
import * as THREE from 'three';

/**
 * The shared colour sets. Each place picks one by `def.params.palette` (or its builder's default).
 * `people` holds the 8 clothing colours the crowd draws from (instanceColor variants).
 *
 * Keys every palette has:
 *   floor wall trim accent light sign ink haze people  (skeleton keys; never removed)
 *   dark      deep recesses, shutters, door leaves
 *   metal     rails, pipes, frames
 *   glow      warm lit interiors (shop windows, cell transoms)
 *   cool      cool lit interiors and screens
 *   night     the blue night strips (§4, dim phase)
 *   below     what the depths fade to (wells, trenches)
 *   above     what heights fade to before the panels
 *   shops     shopfront colours, cycled along a facade
 *   banner    hanging cloth and enamel signs
 */
export const PALETTES = {
  ostrevane: {
    floor: '#4a4640', wall: '#5d5850', trim: '#7a6f5e', accent: '#c98a3a', light: '#ffe2b0', sign: '#1d1c1a', ink: '#f2d9a0', haze: '#b9b2a0',
    people: ['#5a5550', '#6b5d4c', '#4c5560', '#7a6a58', '#3f4a44', '#6e4f45', '#585e6a', '#8a7a62'],
    dark: '#1f1d1a', metal: '#6a675f', glow: '#ffc27a', cool: '#9fc4d8', night: '#5a78c8', below: '#0d0b0a', above: '#c9c2ae',
    shops: ['#6b4a32', '#3f5a52', '#7a3a2a', '#5a5040', '#4a4a5a', '#7a6030', '#405048', '#6a4048'], banner: '#8a3a26',
  },
  kessendine: {
    floor: '#c9c6bd', wall: '#e2dfd6', trim: '#2b3a5c', accent: '#3a5288', light: '#eef4ff', sign: '#1f2a44', ink: '#e8eefc', haze: '#c8ccd2',
    people: ['#2b3a5c', '#3d3d45', '#56585e', '#20283a', '#6a6f7a', '#4a4040', '#2f4a55', '#8a8c90'],
    dark: '#3a3f4a', metal: '#9aa0aa', glow: '#f4f0e0', cool: '#cfe0ff', night: '#6a88d8', below: '#2a2e38', above: '#e8ecf2',
    shops: ['#d8d4ca', '#c4ccd8', '#dcd6c6', '#b8c0cc', '#d0cabc', '#c8d0c8', '#d4ccc4', '#c0c4cc'], banner: '#24365e',
  },
  works: {
    floor: '#3b3833', wall: '#4d4a42', trim: '#8a6a30', accent: '#e0a040', light: '#ffb060', sign: '#191714', ink: '#ffcf70', haze: '#7a6a50',
    people: ['#5f6a5a', '#56605a', '#6a6a5a', '#4a524c', '#707060', '#585048', '#606860', '#4c4c44'],
    dark: '#1a1814', metal: '#5a5850', glow: '#ffb060', cool: '#8ab0a0', night: '#4a6aa0', below: '#0c0a08', above: '#8a7a5a',
    shops: ['#4a4038', '#3a4a40', '#5a4a30', '#40403a', '#4a3a30', '#3a3a34', '#504838', '#3c4440'], banner: '#7a5a20',
  },
  sump: {
    floor: '#2e2a28', wall: '#3a3330', trim: '#7a2a20', accent: '#e04a2a', light: '#ff5a30', sign: '#140f0e', ink: '#ff9a70', haze: '#4a2a22',
    people: ['#4a4038', '#3a3632', '#5a4a3a', '#403a36', '#4c4440', '#383430', '#504840', '#3c3834'],
    dark: '#120e0d', metal: '#4a3e3a', glow: '#ff7040', cool: '#a05040', night: '#6a2a20', below: '#1a0604', above: '#5a3a30',
    shops: ['#3a2a24', '#2e2826', '#4a2a20', '#342c28', '#3a3028', '#2a2422', '#40302a', '#302826'], banner: '#7a2a20',
  },
  terraces: {
    floor: '#3e4438', wall: '#4c5444', trim: '#6a7a4a', accent: '#d050c0', light: '#ff80e0', sign: '#1a1c16', ink: '#d8f0b0', haze: '#8a7a9a',
    people: ['#5a6a4a', '#6a5a4c', '#4c5a5a', '#7a6a5a', '#4a5440', '#6a4f55', '#58606a', '#8a8062'],
    dark: '#1a1c18', metal: '#6a7060', glow: '#ff90e8', cool: '#b0f0a0', night: '#8a50c0', below: '#140c18', above: '#b0a0c0',
    shops: ['#4a5a3a', '#5a4a5a', '#3a5a4a', '#5a5a3a', '#4a4a5a', '#5a4a40', '#3a4a3a', '#504a5a'], banner: '#6a3a6a',
  },
  lantern: {
    floor: '#6a665c', wall: '#8a857a', trim: '#a08a5a', accent: '#e0b060', light: '#fff0d0', sign: '#26241f', ink: '#ffe8b0', haze: '#c8c0a8',
    people: ['#6a6560', '#7b6d5c', '#5c6570', '#8a7a68', '#4f5a54', '#7e5f55', '#68707a', '#9a8a72'],
    dark: '#2e2b26', metal: '#b0a68a', glow: '#ffd8a0', cool: '#c0d8e0', night: '#6a88d0', below: '#141210', above: '#e0d8c4',
    shops: ['#7a6a50', '#5a6a62', '#8a5a44', '#6a6450', '#5a5a6a', '#8a7448', '#566a5e', '#7a5a5e'], banner: '#9a5a2a',
  },
  overlook: {
    floor: '#5a5c60', wall: '#6c7076', trim: '#9a9ca0', accent: '#a0c0e0', light: '#f0f6ff', sign: '#202428', ink: '#e0ecf8', haze: '#a8b8c8',
    people: ['#4a5560', '#5a5a60', '#6a6050', '#3a4450', '#707680', '#5a4a48', '#485a60', '#8a8a90'],
    dark: '#24262a', metal: '#8a8e94', glow: '#ffe8c0', cool: '#d0e4f8', night: '#5a70b0', below: '#30343a', above: '#dce6f0',
    shops: ['#5a5e66', '#6a6a70', '#5a6068', '#646870', '#585c64', '#6c7078', '#60646a', '#5c6066'], banner: '#3a5070',
  },
  clinic: {
    floor: '#8a8c86', wall: '#b8bab2', trim: '#4a7a70', accent: '#5aa090', light: '#f0fff8', sign: '#1c2a28', ink: '#d8f4ec', haze: '#a8b8b0',
    people: ['#5a5550', '#6b5d4c', '#4c5560', '#7a6a58', '#3f4a44', '#6e4f45', '#585e6a', '#8a7a62'],
    dark: '#2a3230', metal: '#8a9490', glow: '#e8fff4', cool: '#c8f0e8', night: '#5a80a0', below: '#1a2220', above: '#d0dcd8',
    shops: ['#9aa49e', '#8a9a94', '#a4aaa2', '#90a09a', '#9a9e96', '#a0a8a0', '#8e9a96', '#98a29c'], banner: '#3a6a60',
  },
};

export function palette(name) {
  return PALETTES[name] ?? PALETTES.ostrevane;
}

// Materials are cached by their arguments so every place shares them. Do not dispose a cached material;
// clearMaterialCache() exists for tearing the whole kit down.
const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

/** Matte surface lit by the hemisphere light. */
export function lambert(color = '#888888', { side = THREE.FrontSide, transparent = false, opacity = 1 } = {}) {
  return cached(`lambert:${color}:${side}:${transparent}:${opacity}`, () => new THREE.MeshLambertMaterial({ color, side, transparent, opacity }));
}

/** Matte surface whose colour comes from vertex colours (what MergeBuilder produces). */
export function vertexLambert({ side = THREE.FrontSide } = {}) {
  return cached(`vertexLambert:${side}`, () => new THREE.MeshLambertMaterial({ vertexColors: true, side }));
}

/** Unlit flat colour (vista shells, far geometry). */
export function basic(color = '#888888', { side = THREE.FrontSide, transparent = false, opacity = 1, fog = true } = {}) {
  return cached(`basic:${color}:${side}:${transparent}:${opacity}:${fog}`, () => new THREE.MeshBasicMaterial({ color, side, transparent, opacity, fog }));
}

/** A glowing surface: light strips, lit windows, screens. Ignores lighting. */
export function emissive(color = '#ffe2b0', intensity = 1, { additive = false, opacity = 1 } = {}) {
  return cached(`emissive:${color}:${intensity}:${additive}:${opacity}`, () => {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      transparent: additive || opacity < 1,
      opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !additive,
    });
    return material;
  });
}

// --- P4 additions -----------------------------------------------------------------------------------

/**
 * Glowing surface whose colour comes from vertex colours (merged lit windows, shop interiors, sign faces).
 * `fogResist` (0–1) keeps some of the glow through the haze, so far windows still twinkle at kilometres.
 */
export function vertexGlow({ additive = false, opacity = 1, fogResist = 0, side = THREE.FrontSide } = {}) {
  return cached(`vertexGlow:${additive}:${opacity}:${fogResist}:${side}`, () => {
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side,
      transparent: additive || opacity < 1,
      opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !additive,
    });
    if (fogResist > 0) resistFog(material, fogResist);
    return material;
  });
}

/** An alias kept for readability in builders: vertex-coloured unlit surface. */
export function vertexBasic(opts = {}) {
  return vertexGlow(opts);
}

/**
 * The house wall: vertex-coloured Lambert with procedural panel seams and grime worked out from world
 * position in the shader, so long merged walls read as metal panels with drips and wear at no texture cost.
 *   seam:  panel size in metres (0 = no seams)
 *   grime: 0–1 how dirty
 */
export function panelled({ seam = 1.2, grime = 0.5, side = THREE.FrontSide } = {}) {
  return cached(`panelled:${seam}:${grime}:${side}`, () => {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSeam = { value: seam };
      shader.uniforms.uGrime = { value: grime };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;\nvarying vec3 vWorldN;')
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          {
            vec4 wp = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              wp = instanceMatrix * wp;
            #endif
            wp = modelMatrix * wp;
            vWorldP = wp.xyz;
            vec3 wn = objectNormal;
            #ifdef USE_INSTANCING
              wn = mat3(instanceMatrix) * wn;
            #endif
            vWorldN = normalize(mat3(modelMatrix) * wn);
          }`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWorldP;
          varying vec3 vWorldN;
          uniform float uSeam;
          uniform float uGrime;
          float p4hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float p4noise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(p4hash(i), p4hash(i + vec2(1.0, 0.0)), f.x), mix(p4hash(i + vec2(0.0, 1.0)), p4hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            vec3 an = abs(vWorldN);
            vec2 uv = an.y > 0.7 ? vWorldP.xz : (an.x > an.z ? vWorldP.zy : vWorldP.xy);
            float shade = 1.0;
            if (uSeam > 0.0) {
              vec2 g = abs(fract(uv / uSeam + 0.5) - 0.5) * uSeam;
              float line = 1.0 - smoothstep(0.0, 0.025, min(g.x, g.y));
              shade -= line * 0.22;
            }
            float n = p4noise(uv * 0.35) * 0.6 + p4noise(uv * 1.7) * 0.4;
            float drip = an.y > 0.7 ? 0.0 : p4noise(vec2(uv.x * 3.0, uv.y * 0.15)) * smoothstep(3.0, 0.0, fract(vWorldP.y / 5.5) * 5.5);
            shade *= 1.0 - uGrime * (0.22 * n + 0.18 * drip);
            diffuseColor.rgb *= shade;
          }`,
        );
    };
    material.customProgramCacheKey = () => `panelled:${seam}:${grime}`;
    return material;
  });
}

/**
 * A sign face: unlit, textured (one canvas texture or a sign atlas), optionally lit by vertex colours.
 * Not cached, because the texture belongs to the place; the caller disposes both.
 */
export function signFace(map, { transparent = false, fog = true, fogResist = 0.35, side = THREE.FrontSide, vertexColors = false, color = '#ffffff' } = {}) {
  const material = new THREE.MeshBasicMaterial({ map, transparent, fog, side, vertexColors, color });
  if (fog && fogResist > 0) resistFog(material, fogResist);
  return material;
}

/** A matte surface with a texture (pictures, terminals that are not lit, cloth). Not cached. */
export function texturedLambert(map, { color = '#ffffff', transparent = false, side = THREE.FrontSide } = {}) {
  return new THREE.MeshLambertMaterial({ map, color, transparent, side });
}

/**
 * Ceiling-panel strips (§4). Lighting.apply drives the uniforms:
 *   uPanels  current panel brightness (0.15 dim … 1 daybright)
 *   uPre     brightness ahead of the rising wave (the night level)
 *   uWave    radius of the rising wave front around uOrigin, in metres (1e9 when no wave is running)
 *   uNight   0–1 how far into the night pattern (every third strip lit blue)
 *   uNightColor
 * Each strip instance or vertex carries `aStrip` (its index), so every third can stay lit at night.
 * Use with StripSet (kit/instancing.js), or any geometry carrying an `aStrip` attribute.
 * Not cached: every place gets its own (so its base colour can be tuned), and disposes it.
 */
export function strip(color = '#ffe2b0', { intensity = 1.0, fogResist = 0.5, additive = false, opacity = 1, nightColor = '#5a78c8' } = {}) {
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(intensity),
    transparent: additive || opacity < 1,
    opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !additive,
  });
  const uniforms = {
    uPanels: { value: 1 },
    uPre: { value: 0.15 },
    uWave: { value: 1e9 },
    uOrigin: { value: new THREE.Vector3() },
    uNight: { value: 0 },
    uNightColor: { value: new THREE.Color(nightColor) },
    uFogResist: { value: fogResist },
  };
  material.userData.stripUniforms = uniforms;
  material.userData.baseColor = material.color.clone();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aStrip;\nvarying float vStrip;\nvarying vec3 vStripW;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        {
          vec4 sp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sp = instanceMatrix * sp;
          #endif
          vStripW = (modelMatrix * sp).xyz;
          vStrip = aStrip;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vStrip;
        varying vec3 vStripW;
        uniform float uPanels; uniform float uPre; uniform float uWave; uniform vec3 uOrigin;
        uniform float uNight; uniform vec3 uNightColor; uniform float uFogResist;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float d = length(vStripW.xz - uOrigin.xz);
          float reached = 1.0 - smoothstep(uWave - 6.0, uWave, d);
          float level = mix(uPre, uPanels, reached);
          float third = step(mod(floor(vStrip + 0.5), 3.0), 0.5);
          vec3 day = diffuseColor.rgb * level;
          vec3 night = mix(diffuseColor.rgb * 0.04, uNightColor * 0.9, third);
          diffuseColor.rgb = mix(day, night, uNight * (1.0 - reached * step(uWave, 1e8)));
        }`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * (1.0 - uFogResist) );
        #endif`,
      );
  };
  material.customProgramCacheKey = () => 'p4strip';
  return material;
}

/** Make a material keep `amount` of its own colour through the fog (glows read through the haze). */
export function resistFog(material, amount = 0.5) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    shader.uniforms.uFogResistAll = { value: amount };
    if (!shader.fragmentShader.includes('uFogResistAll')) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFogResistAll;')
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactorR = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
            #else
              float fogFactorR = smoothstep( fogNear, fogFar, vFogDepth );
            #endif
            gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactorR * (1.0 - uFogResistAll) );
          #endif`,
        );
    }
  };
  const key = material.customProgramCacheKey?.call(material) ?? '';
  material.customProgramCacheKey = () => `${key}|fogResist:${amount}`;
  return material;
}

export function clearMaterialCache() {
  for (const material of cache.values()) material.dispose();
  cache.clear();
}
