// Owner: P5 — World: away places.
// The `hall` builder (§7.2 #4 infirmary, #10 kessGate) and the small construction kit every P5 builder
// shares (makePlace). Variants: 'infirmary' (default) and 'checkpoint'.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAMERA, RENDER, TIME } from '../../config.js';
import { box, cylinder, plane, MergeBuilder } from '../kit/geometry.js';
import { palette as paletteOf, vertexLambert } from '../kit/materials.js';
import { sign as signTexture, board as boardTexture } from '../kit/textures.js';

const DEG = Math.PI / 180;
const MAX_POINT_LIGHTS = RENDER.budget?.pointLights ?? 4;

// ================================================================================================
// Shared P5 kit
// ================================================================================================

/** Far counts at the current quality (§11.11: 'low' halves them). */
export function q(n) {
  return Math.max(1, Math.round(RENDER.quality === 'low' ? n * RENDER.lowQualityMul : n));
}

/** Heading (radians, the player's convention: direction (sin h, cos h)) from one point toward another. */
export function headingTo(x, z, tx, tz) {
  return Math.atan2(tx - x, tz - z);
}

/** Local hour of a light schedule (pure arithmetic on t; builders never read the sim state). */
export function scheduleHour(t, schedule = 'ostrevane') {
  const h = (t + (TIME.scheduleOffsets?.[schedule] ?? 0)) % 24;
  return h < 0 ? h + 24 : h;
}

export function hhmm(hour) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Collect geometry for one place. Every P5 builder starts with makePlace(def, 'palette') and ends with
 * P.finish({...}) which returns a complete PlaceView (§11.7). Static architecture goes into three merged
 * meshes: solid (vertex-coloured Lambert), strips (ceiling panels the Lighting system dims by phase) and
 * glow (screens and lamps that keep their own light). Everything the place creates is disposed with it;
 * the kit's cached geometries and materials are never disposed here.
 */
export function makePlace(def, fallbackPalette = 'ostrevane') {
  const params = def.params ?? {};
  const pal = paletteOf(params.palette ?? fallbackPalette);
  const group = new THREE.Group();
  group.name = `place:${def.id}`;
  const owned = [];
  const own = (thing) => {
    owned.push(thing);
    return thing;
  };

  const solidMat = vertexLambert();
  const doubleMat = vertexLambert({ side: THREE.DoubleSide });
  const stripMat = own(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const glowMat = own(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const glassMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  const merge = new MergeBuilder();

  const P = {
    def, params, pal, group, owned, own,
    anchors: {}, rects: [], blocks: [], lanes: [], farLanes: [], points: [], stripMaterials: [stripMat], updaters: [],
    mats: { solid: solidMat, double: doubleMat, strip: stripMat, glow: glowMat, glass: glassMat },

    /** Any geometry into the static merge. place: { position, rotationY, rotation, scale, color }. */
    add(geometry, place, material = solidMat) {
      merge.add(geometry, place, material);
      return P;
    },
    /** A box with its base at y (x, z centred). */
    box(x, y, z, w, h, d, color, ry = 0, material = solidMat) {
      merge.add(box(w, h, d), { position: [x, y, z], rotationY: ry, color }, material);
      return P;
    },
    /** A box spanning two corners in x/z (axis aligned), base at y. */
    span(x0, z0, x1, z1, y, h, color, material = solidMat) {
      const w = Math.abs(x1 - x0) || 0.05;
      const d = Math.abs(z1 - z0) || 0.05;
      merge.add(box(w, h, d), { position: [(x0 + x1) / 2, y, (z0 + z1) / 2], color }, material);
      return P;
    },
    cyl(x, y, z, rTop, rBottom, h, color, segments = 12, material = solidMat, rotation = null) {
      merge.add(cylinder(rTop, rBottom, h, segments), rotation ? { position: [x, y, z], rotation, color } : { position: [x, y, z], color }, material);
      return P;
    },
    /** Ceiling-panel light: dimmed and coloured by the sector's light phase (lighting.js). */
    strip(x, y, z, w, h, d, color = pal.light, ry = 0) {
      merge.add(box(w, h, d), { position: [x, y, z], rotationY: ry, color }, stripMat);
      return P;
    },
    /** Self-lit (screens, lamps, warning lights): not dimmed by the phase. */
    glow(x, y, z, w, h, d, color, ry = 0) {
      merge.add(box(w, h, d), { position: [x, y, z], rotationY: ry, color }, glowMat);
      return P;
    },
    /** A pane of glass, w × h, centred at (x, y, z), facing +z turned by ry. */
    glass(x, y, z, w, h, ry = 0, color = '#a8c8d0') {
      merge.add(plane(w, h), { position: [x, y, z], rotationY: ry, color }, glassMat);
      return P;
    },

    anchor(id, x, z, heading = 0, radius = 1.7, y = 0) {
      P.anchors[id] = { x, y, z, heading, radius };
      return P.anchors[id];
    },
    walk(x0, z0, x1, z1) {
      P.rects.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
    },
    block(x0, z0, x1, z1) {
      P.blocks.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
    },
    /** A solid box that also blocks walking (footprint). */
    solid(x, y, z, w, h, d, color) {
      P.box(x, y, z, w, h, d, color);
      P.block(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    },
    lane(lane) {
      P.lanes.push({ width: 1, weight: 1, ...lane });
    },

    /** A one-line sign of height h, centred at (x, y, z), facing +z turned by ry. Returns the mesh. */
    sign(text, x, y, z, ry = 0, h = 0.6, opts = {}) {
      const texture = own(signTexture(text, { bg: pal.sign, ink: pal.ink, height: 96, ...opts }));
      const aspect = texture.userData.aspect ?? 4;
      const geometry = own(new THREE.PlaneGeometry(h * aspect, h));
      const material = own(new THREE.MeshBasicMaterial({ map: texture, fog: opts.fog ?? true, transparent: !!opts.transparent, side: opts.double ? THREE.DoubleSide : THREE.FrontSide }));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = ry;
      group.add(mesh);
      return mesh;
    },
    /** A multi-line board of width w (height follows the text), centred at (x, y, z). */
    board(lines, x, y, z, ry = 0, w = 2, opts = {}) {
      const texture = own(boardTexture(lines, { bg: pal.sign, ink: pal.ink, ...opts }));
      const image = texture.image;
      const h = w * (image.height / image.width);
      const geometry = own(new THREE.PlaneGeometry(w, h));
      const material = own(new THREE.MeshBasicMaterial({ map: texture, fog: opts.fog ?? true }));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = ry;
      group.add(mesh);
      return mesh;
    },
    /**
     * A sign drawn by `draw(g, w, h, arg)` on a canvas of pw × ph pixels, shown as a w-metre-wide plane.
     * Returns { mesh, redraw(arg) } for things that change (clocks, counters, the news ticker).
     */
    canvasSign(pw, ph, w, x, y, z, ry, draw, { fog = true, transparent = false } = {}) {
      const canvas = document.createElement('canvas');
      canvas.width = pw;
      canvas.height = ph;
      const g = canvas.getContext('2d');
      const texture = own(new THREE.CanvasTexture(canvas));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const geometry = own(new THREE.PlaneGeometry(w, w * (ph / pw)));
      const material = own(new THREE.MeshBasicMaterial({ map: texture, fog, transparent }));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = ry;
      group.add(mesh);
      let last = null;
      const redraw = (arg) => {
        if (arg === last) return;
        last = arg;
        g.clearRect(0, 0, pw, ph);
        draw(g, pw, ph, arg);
        texture.needsUpdate = true;
      };
      redraw(undefined);
      return { mesh, redraw };
    },
    /**
     * Many small signs in ONE draw call: every label is drawn into a shared canvas atlas and the planes are
     * merged. items: [{ text, x, y, z, ry, h, ink?, bg? }]. opts: { bg, ink, mono, fog, double }.
     */
    labels(items, opts = {}) {
      if (!items.length) return null;
      const bg = opts.bg ?? pal.sign;
      const ink = opts.ink ?? pal.ink;
      const cellH = 64;
      const font = `${opts.bold === false ? '' : '600 '}${Math.round(cellH * 0.6)}px ${opts.mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`;
      const measure = document.createElement('canvas').getContext('2d');
      measure.font = font;
      const atlasW = 1024;
      let cx = 0;
      let cy = 0;
      const cells = items.map((item) => {
        const w = Math.min(atlasW, Math.ceil(measure.measureText(item.text).width + cellH * 0.6));
        if (cx + w > atlasW) {
          cx = 0;
          cy += cellH;
        }
        const cell = { x: cx, y: cy, w };
        cx += w;
        return cell;
      });
      const atlasH = THREE.MathUtils.ceilPowerOfTwo(cy + cellH);
      const canvas = document.createElement('canvas');
      canvas.width = atlasW;
      canvas.height = atlasH;
      const g = canvas.getContext('2d');
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      items.forEach((item, i) => {
        const c = cells[i];
        g.fillStyle = item.bg ?? bg;
        g.fillRect(c.x, c.y, c.w, cellH);
        g.fillStyle = item.ink ?? ink;
        g.fillText(item.text, c.x + c.w / 2, c.y + cellH * 0.54);
      });
      const texture = own(new THREE.CanvasTexture(canvas));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const parts = items.map((item, i) => {
        const c = cells[i];
        const h = item.h ?? 0.5;
        const geometry = new THREE.PlaneGeometry(h * (c.w / cellH), h);
        const uv = geometry.attributes.uv;
        const u0 = c.x / atlasW;
        const u1 = (c.x + c.w) / atlasW;
        const v1 = 1 - c.y / atlasH;
        const v0 = 1 - (c.y + cellH) / atlasH;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? v1 : v0);
        geometry.rotateY(item.ry ?? 0);
        geometry.translate(item.x, item.y, item.z);
        return geometry;
      });
      const merged = own(mergeGeometries(parts, false));
      for (const part of parts) part.dispose();
      const material = own(new THREE.MeshBasicMaterial({ map: texture, fog: opts.fog ?? true, side: opts.double ? THREE.DoubleSide : THREE.FrontSide }));
      const mesh = new THREE.Mesh(merged, material);
      group.add(mesh);
      return mesh;
    },
    /** A point light (≤ 4 per place, §11.11). Returns the light or null over budget. */
    light(color, intensity, distance, x, y, z, decay = 1.2) {
      if (P.points.length >= MAX_POINT_LIGHTS) return null;
      const light = new THREE.PointLight(color, intensity, distance, decay);
      light.position.set(x, y, z);
      group.add(light);
      P.points.push(light);
      return light;
    },
    /** Add a ready-made object (instanced meshes, points) and keep it for disposal. */
    addObject(object, { geometry = false, material = false } = {}) {
      group.add(object);
      if (geometry && object.geometry) own(object.geometry);
      if (material && object.material) own(object.material);
      return object;
    },
    onUpdate(fn) {
      P.updaters.push(fn);
    },

    /**
     * Assemble the PlaceView. opts: { hemi: [sky, ground], hemiScale, fog: { color, density, phaseMix? }, far,
     * ceilingY, camera: { min, max, minPitch, maxPitch } (degrees for pitch), vantage: { pos, look }, slidewalks,
     * background (false: the place draws its own sky), onLight (lighting.js calls it after each apply) }.
     */
    finish(opts = {}) {
      const built = merge.build();
      for (const mesh of built.children) own(mesh.geometry);
      group.add(built);

      const [sky, ground] = opts.hemi ?? ['#e8f0ff', pal.floor];
      const hemi = new THREE.HemisphereLight(sky, ground, 1);
      group.add(hemi);

      const vantage = opts.vantage ?? { pos: [0, 8, 10], look: [0, 1, 0] };
      const [vx, vy, vz] = vantage.pos;
      P.anchors.vantage = { x: vx, y: vy, z: vz, heading: headingTo(vx, vz, vantage.look[0], vantage.look[2]), radius: 0 };

      const cam = opts.camera ?? {};
      let clock = 0;
      // Screenshot and checking aids for headless Chrome (URL flags; inert otherwise): ?p5stats logs draw calls and
      // anchor reachability, ?p5cam=x,y,z,lx,ly,lz or ?p5vantage pins the camera, ?p5noui hides the DOM.
      if (typeof location !== 'undefined' && location.search.includes('p5stats')) {
        // Every entry, exit and hotspot anchor must stand where the player can stand.
        const ok = (x, z) => P.rects.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1) &&
          !P.blocks.some(([x0, z0, x1, z1]) => x > x0 - 0.3 && x < x1 + 0.3 && z > z0 - 0.3 && z < z1 + 0.3);
        const ids = [...(def.entries ?? []), ...(def.exits ?? []).map((e) => e.id), ...(def.hotspots ?? []).map((h) => h.id)];
        const bad = ids.filter((id) => !P.anchors[id] || !ok(P.anchors[id].x, P.anchors[id].z));
        console.log('P5ANCHORS', def.id, bad.length ? `UNREACHABLE ${bad.join(',')}` : 'all reachable');
        setTimeout(() => console.log('P5STATS', def.id, JSON.stringify(window.ecu?.game?.renderer?.info?.render), window.ecu?.game?.scene?.fog?.color?.getHexString(), window.ecu?.game?.scene?.fog?.density), 5000);
      }
      const camParam = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('p5cam') : null;
      if (typeof location !== 'undefined' && location.search.includes('p5noui')) {
        const ui = document.getElementById('ui');
        if (ui) ui.style.visibility = 'hidden';
      }
      if (camParam || (typeof location !== 'undefined' && location.search.includes('p5vantage'))) {
        const [cx, cy, cz, lx, ly, lz] = camParam ? camParam.split(',').map(Number) : [...vantage.pos, ...vantage.look];
        const hook = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), new THREE.MeshBasicMaterial());
        hook.renderOrder = -1e9;
        hook.frustumCulled = false;
        hook.onBeforeRender = (renderer, scene, camera) => {
          camera.position.set(cx, cy, cz);
          camera.lookAt(lx, ly, lz);
          camera.updateMatrixWorld(true);
        };
        group.add(hook);
        group.traverse((o) => { o.frustumCulled = false; }); // the hook moves the camera after culling
      }
      const view = {
        group,
        anchors: P.anchors,
        walk: { rects: P.rects, blocks: P.blocks, floorY: 0, ceilingY: opts.ceilingY ?? 6, ...(opts.slidewalks ? { slidewalks: opts.slidewalks } : {}) },
        lanes: P.lanes,
        farLanes: P.farLanes,
        lights: { hemi, points: P.points, stripMaterials: P.stripMaterials, hemiScale: opts.hemiScale ?? 1.6 },
        fog: opts.fog ?? { color: pal.haze, density: 0.012 },
        far: opts.far ?? RENDER.far,
        camera: {
          min: cam.min ?? CAMERA.zoom[0],
          max: cam.max ?? CAMERA.zoom[1],
          minPitch: (cam.minPitch ?? CAMERA.pitchDeg[0]) * DEG,
          maxPitch: (cam.maxPitch ?? CAMERA.pitchDeg[1]) * DEG,
          ...(cam.fixed ? { fixed: cam.fixed } : {}),
        },
        vantage,
        ...(opts.background === false ? { background: false } : {}),
        onLight(light, dt) {
          mixFog(light);
          opts.onLight?.(light, dt);
        },
        update(dt, t, phaseInfo) {
          if (Number.isFinite(dt)) clock += dt;
          for (const fn of P.updaters) fn(dt, t, phaseInfo, clock);
        },
        dispose() {
          for (const thing of owned) thing.dispose?.();
          owned.length = 0;
        },
      };

      // DESIGN: lighting.js mixes the place's haze half-and-half with the phase's fog unless view.fog.phaseMix
      // says otherwise; if phaseMix did not survive the trip through placeManager, apply it here, after the
      // lighting pass, so the sump stays red and the works stay amber instead of the Row's grey.
      const wantedMix = opts.fog?.phaseMix;
      const baseFog = new THREE.Color(opts.fog?.color ?? pal.haze);
      const brown = new THREE.Color('#5a4630');
      const mixed = new THREE.Color();
      function mixFog(light) {
        if (wantedMix == null || view.fog?.phaseMix != null || !light?.fogColor) return;
        const scene = group.parent;
        if (!scene?.isScene || !scene.fog) return;
        mixed.copy(baseFog).lerp(brown, (light.bad ?? 0) * 0.35).multiplyScalar(0.35 + 0.65 * (light.panels ?? 1));
        mixed.lerp(light.fogColor, Math.min(1, wantedMix * 2));
        scene.fog.color.copy(mixed);
        if (view.background !== false && scene.background?.isColor) scene.background.copy(mixed);
      }
      return view;
    },
  };
  return P;
}

/**
 * Build one vertex-coloured BufferGeometry from parts (for InstancedMesh templates):
 *   shapeGeometry((add) => { add(box(1,1,1), { position: [0,0,0], color: '#888' }); … })
 * The caller owns (and disposes) the result.
 */
export function shapeGeometry(fill) {
  const merge = new MergeBuilder();
  const material = vertexLambert();
  fill((geometry, place) => merge.add(geometry, place, material));
  const built = merge.build();
  return built.children[0].geometry;
}

/** An instanced mesh of a vertex-coloured template; the place owns the material and the template. */
export function instanced(P, geometry, max, { material = null } = {}) {
  const mat = material ?? P.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const mesh = new THREE.InstancedMesh(geometry, mat, max);
  mesh.count = 0;
  mesh.frustumCulled = false;
  P.own(geometry);
  P.own(mesh);
  P.group.add(mesh);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  return {
    mesh,
    /** Append one instance; s is a number or [sx, sy, sz]; rot is ry or [rx, ry, rz]. */
    push(x, y, z, rot = 0, s = 1, color = null) {
      const i = mesh.count;
      if (i >= max) return -1;
      dummy.position.set(x, y, z);
      if (Array.isArray(rot)) dummy.rotation.set(rot[0], rot[1], rot[2]);
      else dummy.rotation.set(0, rot, 0);
      if (Array.isArray(s)) dummy.scale.set(s[0], s[1], s[2]);
      else dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (color != null) mesh.setColorAt(i, tint.set(color));
      else if (mesh.instanceColor) mesh.setColorAt(i, tint.set('#ffffff'));
      mesh.count = i + 1;
      return i;
    },
    commit() {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere?.();
    },
  };
}

/**
 * Soft round particles (steam, embers, dust, rain motes) with per-particle size and alpha, drawn in one
 * call. The caller animates `pos`, `size` and `alpha` and calls commit(). Fades out between fadeFrom and
 * fadeTo metres from the camera (it ignores scene fog).
 */
export function softPoints(P, count, { color = '#ffffff', opacity = 1, additive = false, fadeFrom = 60, fadeTo = 160 } = {}) {
  const geometry = P.own(new THREE.BufferGeometry());
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const alpha = new Float32Array(count);
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const uniforms = {
    uColor: { value: new THREE.Color(color) },
    uOpacity: { value: opacity },
    uScale: { value: 600 },
    uFade: { value: new THREE.Vector2(fadeFrom, fadeTo) },
  };
  const material = P.own(new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      attribute float aSize; attribute float aAlpha;
      uniform float uScale; uniform vec2 uFade;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = clamp(aSize * uScale / max(d, 0.1), 0.0, 512.0);
        vAlpha = aAlpha * (1.0 - smoothstep(uFade.x, uFade.y, d)) * smoothstep(0.3, 2.0, d);
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.0, 1.0, r);
        gl_FragColor = vec4(uColor, a * a * vAlpha * uOpacity);
        if (gl_FragColor.a < 0.003) discard;
      }`,
  }));
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  P.group.add(points);
  return {
    points, pos, size, alpha, uniforms,
    commit() {
      uniforms.uScale.value = (typeof innerHeight === 'number' ? innerHeight : 720) * Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, RENDER.pixelRatioMax) * 0.83;
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.aSize.needsUpdate = true;
      geometry.attributes.aAlpha.needsUpdate = true;
    },
  };
}

/** A soft radial-gradient texture (glow cards, steam banks, light pools). Owned by the place. */
export function radialTexture(P, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = P.own(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A camera-independent glow card: an additive soft quad of w × h at (x, y, z), facing +z turned by ry. */
export function glowCard(P, x, y, z, w, h, color, opacity = 0.5, ry = 0, { additive = true, texture = null } = {}) {
  const map = texture ?? (P._radial ??= radialTexture(P));
  const material = P.own(new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false, side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(P.own(new THREE.PlaneGeometry(w, h)), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  P.group.add(mesh);
  return mesh;
}

/**
 * Many soft cards (glows, steam banks, light pools, floor sheens) merged into ONE mesh with per-card colour
 * and alpha. cards: [{ x, y, z, w, h, color, alpha, ry?, flat? (lying on the floor), cross? (two crossed
 * quads so it reads from every side) }]. opts: { texture, additive, fog }.
 */
export function cardBatch(P, cards, { texture = null, additive = true, fog = false, depthTest = true } = {}) {
  if (!cards.length) return null;
  const quads = [];
  const color = new THREE.Color();
  for (const c of cards) {
    const turns = c.cross ? [0, Math.PI / 2] : [0];
    for (const turn of turns) {
      const geometry = new THREE.PlaneGeometry(c.w, c.h);
      if (c.flat) geometry.rotateX(-Math.PI / 2);
      geometry.rotateY((c.ry ?? 0) + turn);
      geometry.translate(c.x, c.y, c.z);
      color.set(c.color ?? '#ffffff');
      const n = geometry.attributes.position.count;
      const colors = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) colors.set([color.r, color.g, color.b, c.alpha ?? 0.5], i * 4);
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
      quads.push(geometry);
    }
  }
  const merged = P.own(mergeGeometries(quads, false));
  for (const quad of quads) quad.dispose();
  const map = texture ?? (P._radial ??= radialTexture(P));
  const material = P.own(new THREE.MeshBasicMaterial({
    map, vertexColors: true, transparent: true, depthWrite: false, depthTest, fog, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  }));
  const mesh = new THREE.Mesh(merged, material);
  mesh.frustumCulled = false;
  P.group.add(mesh);
  return mesh;
}

/**
 * Turn a mesh about its vertical axis to face whatever camera draws it (builders never hold the camera;
 * the renderer hands it to onBeforeRender, before the model-view matrix is formed).
 */
export function billboardY(mesh) {
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const p = mesh.position;
    mesh.rotation.y = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
    mesh.updateMatrixWorld(true);
  };
  return mesh;
}

/** A bench of length len along x (rotated by ry), seat 0.45 high, with a back on the −z side (before rotation). */
export function bench(P, x, z, len, ry = 0, { seat = '#6a5a48', frame = '#3a3632', back = true } = {}) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const [sx, sz] = at(0, 0);
  P.box(sx, 0.4, sz, len, 0.06, 0.45, seat, ry);
  if (back) {
    const [bx, bz] = at(0, -0.22);
    P.box(bx, 0.45, bz, len, 0.45, 0.05, seat, ry);
  }
  for (const lx of [-len / 2 + 0.15, len / 2 - 0.15]) {
    const [lx2, lz2] = at(lx, 0);
    P.box(lx2, 0, lz2, 0.06, 0.4, 0.4, frame, ry);
  }
  // Footprint (axis-aligned bound of the rotated bench).
  const hw = Math.abs(c) * len / 2 + Math.abs(s) * 0.3;
  const hd = Math.abs(s) * len / 2 + Math.abs(c) * 0.3;
  P.block(x - hw, z - hd, x + hw, z + hd);
}

/** Seat positions along a bench (for loiter and queue lanes), sitting a little forward of its centre line. */
export function seats(x, z, len, ry = 0, spacing = 0.62) {
  const out = [];
  const n = Math.max(1, Math.floor(len / spacing));
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (let i = 0; i < n; i++) {
    const lx = -len / 2 + spacing * (i + 0.5) + (len - n * spacing) / 2;
    out.push([x + lx * c + 0.12 * s, z - lx * s + 0.12 * c]);
  }
  return out;
}

/** A doorway frame in a wall that runs along x (facing ±z), with a lit lintel sign. */
export function doorway(P, x, z, w, h, { color = '#2a2a2a', fill = '#0c0d10', label = null, signOpts = {}, ry = 0, glowFill = false } = {}) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const off = (lx) => [x + lx * c, z - lx * s];
  for (const lx of [-w / 2 - 0.15, w / 2 + 0.15]) {
    const [px, pz] = off(lx);
    P.box(px, 0, pz, 0.3, h + 0.3, 0.4, color, ry);
  }
  P.box(x, h, z, w + 0.6, 0.3, 0.4, color, ry);
  if (glowFill) P.glow(x, 0, z, w, h, 0.05, fill, ry);
  else P.box(x, 0, z, w, h, 0.05, fill, ry);
  if (label) P.sign(label, x + 0.24 * s, h + 0.55, z + 0.24 * c, ry, 0.42, signOpts);
}

// ================================================================================================
// The hall builder
// ================================================================================================

export function build(def, kit, rng) {
  const variant = def.params?.variant ?? 'infirmary';
  if (variant === 'checkpoint') return buildCheckpoint(def, rng);
  return buildInfirmary(def, rng);
}

// ------------------------------------------------------------------------------------------------
// Infirmary (§7.2 #4): 20 × 14 m, benches with a queue crowd, a "Now serving" board, three curtained
// bays, and a glass partition onto the larger, darker overflow hall ("Overflow · closed").
// ------------------------------------------------------------------------------------------------
function buildInfirmary(def, rng) {
  const P = makePlace(def, 'clinic');
  const { pal } = P;
  const W = def.params?.width ?? 20;
  const D = def.params?.depth ?? 14;
  const H = 4.2;
  const hx = W / 2;
  const hz = D / 2;
  const serving = def.params?.serving ?? 4882;
  const bays = def.params?.bays ?? 3;

  const floor = '#9a9c94';
  const wall = pal.wall;
  const lower = '#7a9a90'; // painted dado
  const trim = pal.trim;
  const doorX = -6.5;

  // --- Shell ----------------------------------------------------------------------------------------
  P.box(0, -0.2, 0, W, 0.2, D, floor);
  // Floor tiles: a darker grid every 1.2 m.
  for (let x = -hx + 1.2; x < hx; x += 1.2) P.box(x, 0, 0, 0.03, 0.005, D, '#8a8c84');
  for (let z = -hz + 1.2; z < hz; z += 1.2) P.box(0, 0, z, W, 0.005, 0.03, '#8a8c84');
  // The green line: door → dispenser → benches → desk.
  P.box(doorX, 0.006, 3.6, 0.16, 0.004, 6.8, '#3a8a6a');
  P.box(-1.3, 0.006, 0.2, 10.4, 0.004, 0.16, '#3a8a6a');
  P.box(3.8, 0.006, -2.4, 0.16, 0.004, 5.4, '#3a8a6a');
  // Ceiling and its panel lights.
  P.box(0, H, 0, W, 0.2, D, '#c8cac2');
  for (let x = -hx + 2.5; x < hx; x += 5) for (let z = -hz + 2.3; z < hz; z += 4.6) P.strip(x, H - 0.05, z, 2.6, 0.05, 0.9, '#f4fffa');
  // Walls: north (back), south (door wall), east (bays). West is the glass partition.
  const wallRun = (x0, z0, x1, z1) => {
    P.span(x0, z0, x1, z1, 0, H, wall);
    P.span(x0, z0, x1, z1, 0, 1.1, lower);
    P.span(x0, z0, x1, z1, 1.1, 0.06, trim);
  };
  wallRun(-hx, -hz - 0.15, hx, -hz); // north
  wallRun(doorX + 1.3, hz, hx, hz + 0.15); // south, east of the door
  wallRun(-hx, hz, doorX - 1.3, hz + 0.15); // south, west of the door
  P.span(doorX - 1.3, hz, doorX + 1.3, hz + 0.15, 2.7, H - 2.7, wall); // lintel
  wallRun(hx, -hz, hx + 0.15, hz); // east

  // The doorway onto Tallow Row: the Row's amber light falls through it.
  P.glow(doorX, 0, hz + 1.2, 2.6, 2.7, 0.05, '#c88a40');
  P.box(doorX, 0, hz + 0.6, 2.6, 0.02, 1.2, '#4a4640');
  P.sign('TALLOW ROW', doorX, 3.1, hz - 0.02, Math.PI, 0.32, { bg: '#1c2a28', ink: '#d8f4ec' });
  P.anchor('toRow', doorX, hz - 0.8, 0, 1.6);
  P.anchor('fromRow', doorX, hz - 2.2, Math.PI, 1);

  // --- The west glass partition onto the Overflow hall -------------------------------------------
  const gz0 = -hz;
  const gz1 = 4.2;
  P.span(-hx - 0.15, gz1, -hx, hz, 0, H, wall); // solid stub by the door
  P.span(-hx - 0.15, gz0, -hx, gz1, 0, 0.9, lower); // sill
  P.span(-hx - 0.15, gz0, -hx, gz1, 3.2, H - 3.2, wall); // header
  for (let z = gz0; z <= gz1 + 0.01; z += (gz1 - gz0) / 5) P.box(-hx - 0.07, 0.9, z, 0.12, 2.3, 0.12, trim);
  P.glass(-hx - 0.07, 2.05, (gz0 + gz1) / 2, gz1 - gz0, 2.3, Math.PI / 2, '#b8d0d0');
  P.sign('OVERFLOW · CLOSED', -hx - 0.1, 2.9, -2.2, Math.PI / 2, 0.24, { bg: '#3a1a16', ink: '#ffc0b0' });

  // The Overflow hall itself: 30 × 26 m, dim, chairs up on the benches, one strip lit.
  const ox0 = -hx - 30;
  const ox1 = -hx - 0.2;
  P.box((ox0 + ox1) / 2, -0.2, -1, 30, 0.2, 26, '#5a5c58');
  P.box((ox0 + ox1) / 2, 5.4, -1, 30, 0.2, 26, '#4a4c48');
  P.span(ox0, -14, ox1, -14.2, 0, 5.4, '#6a6c66');
  P.span(ox0, 12, ox1, 12.2, 0, 5.4, '#6a6c66');
  P.span(ox0 - 0.2, -14, ox0, 12, 0, 5.4, '#6a6c66');
  for (let row = 0; row < 9; row++) {
    const z = -11 + row * 2.4;
    for (const x of [-23, -16.5]) {
      P.box(x, 0.4, z, 5.4, 0.06, 0.45, '#5a5248');
      P.box(x, 0.45, z - 0.22, 5.4, 0.45, 0.05, '#5a5248');
      // Stacked chairs, up-ended on the benches.
      for (let k = -2; k <= 2; k += 1.3) P.box(x + k, 0.46, z, 0.42, 0.55, 0.4, '#4a5450');
    }
  }
  P.strip(-25, 5.3, -1, 0.4, 0.05, 20, '#8aa0a0');
  P.board(['OVERFLOW HALL B', 'OPENS AT 6,000 WAITING', 'OR BY ORDER OF THE WARD'], -28.5, 2.8, -1, Math.PI / 2, 4, { bg: '#20201e', ink: '#9ab0aa', lineHeight: 28 });

  // --- North wall: the Now Serving board, the clock, notices --------------------------------------
  const nowServing = P.canvasSign(512, 160, 3.4, -3.6, 3.15, -hz + 0.05, 0, (g, w, h, n) => {
    g.fillStyle = '#120806';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4a7a70';
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#d8f4ec';
    g.font = '600 34px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('NOW SERVING', w / 2, 46);
    g.fillStyle = '#ff5a3a';
    g.font = '700 84px ui-monospace, monospace';
    g.fillText(n == null ? String(serving).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : n, w / 2, 134);
  });
  P.box(-3.6, 2.55, -hz + 0.02, 3.6, 1.2, 0.05, '#1c2a28');
  // The number advances about every 9 game minutes while open.
  P.onUpdate((dt, t) => {
    const hour = scheduleHour(t, def.lightSchedule);
    const restday = Math.floor(t / 24) % 6 === 5;
    const open = hour >= 8 && hour < 20 && !restday;
    const n = serving + (open ? Math.floor((hour - 8) * 6.5) : 0);
    nowServing.redraw(n.toLocaleString('en-US'));
  });
  const wallClock = P.canvasSign(128, 128, 0.6, 1.4, 3.2, -hz + 0.05, 0, (g, w, h, hour) => {
    g.fillStyle = '#e8ece4';
    g.beginPath();
    g.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#2a3a38';
    g.lineWidth = 5;
    g.stroke();
    if (hour == null) return;
    const hand = (angle, len, width) => {
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(w / 2, h / 2);
      g.lineTo(w / 2 + Math.sin(angle) * len, h / 2 - Math.cos(angle) * len);
      g.stroke();
    };
    hand(((hour % 12) / 12) * Math.PI * 2, 30, 6);
    hand(((hour % 1) * Math.PI * 2), 46, 3);
  }, { transparent: true });
  P.onUpdate((dt, t) => wallClock.redraw(Math.floor(scheduleHour(t, def.lightSchedule) * 60) / 60));

  P.board(['TAKE A NUMBER. SIT. YOU WILL BE CALLED.', 'One condition per visit.', 'Sick chits for today and tomorrow only.', 'Closed Restday.'],
    -8.0, 2.4, -hz + 0.05, 0, 2.6, { bg: '#1c2a28', ink: '#d8f4ec', lineHeight: 26 });
  P.board(['THE AIR IN HERE IS SHARED.', 'Coughing? Take a mask from the tray.', 'Leave the mask for the next one.'],
    7.6, 2.35, -hz + 0.05, 0, 2.2, { bg: '#e8ece4', ink: '#2a4a44', lineHeight: 26 });
  // A child's drawing pinned near the desk: a dome with a sun over it.
  P.canvasSign(128, 100, 0.5, 5.6, 1.7, -hz + 0.05, 0, (g, w, h) => {
    g.fillStyle = '#f4f0e0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e0b020';
    g.beginPath();
    g.arc(96, 24, 14, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#3a6ab0';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(56, 96, 44, Math.PI, 0);
    g.stroke();
    g.fillStyle = '#c04040';
    g.fillRect(48, 70, 8, 26);
  });

  // --- Number dispenser, by the door --------------------------------------------------------------
  const tx = -4.4;
  const tz = 3.4;
  P.solid(tx, 0, tz, 0.35, 1.15, 0.35, '#3a5a54');
  P.box(tx, 1.15, tz, 0.5, 0.42, 0.34, '#d8e4de');
  P.glow(tx, 1.24, tz + 0.18, 0.28, 0.12, 0.01, '#ff7050');
  P.sign('TAKE A NUMBER', tx, 1.85, tz, 0, 0.18, { bg: '#1c2a28', ink: '#d8f4ec' });
  P.anchor('ticket', tx, tz + 1.0, Math.PI, 1.7);

  // --- Benches: four rows facing the board --------------------------------------------------------
  const rows = [-4.2, -2.4, -0.6, 1.2];
  const benchSegs = [[-6.6, 4.4], [-1.2, 3.6]]; // [centre x, length]
  const seatRows = [];
  for (const z of rows) {
    const row = [];
    for (const [x, len] of benchSegs) {
      bench(P, x, z, len, Math.PI, { seat: '#5a7a72', frame: '#2a3a38' });
      row.push(...seats(x, z, len, Math.PI));
    }
    row.sort((a, b) => a[0] - b[0]);
    seatRows.push(row);
  }
  // Queue lane 'ticket': the slots are seats, front row first (slot 0 is next to be called), snaking back.
  const queuePoints = [];
  seatRows.forEach((row, i) => queuePoints.push(...(i % 2 ? [...row].reverse() : row)));
  P.lane({ id: 'ticket', kind: 'queue', points: queuePoints, width: 0.4, weight: 1, slots: queuePoints.length, seated: true });
  // People standing along the back wall when the benches are full, and at the water cooler.
  P.lane({ id: 'standing', kind: 'loiter', points: [[-8.8, 3.6], [-8.8, 2.4], [-8.8, 0.4], [6.2, 5.8], [4.2, 6.1], [0.5, 6.2], [-2.4, 6.2]], width: 0.4, weight: 0.5 });
  // A nurse's path between the desk and the bays, and visitors from the door.
  P.lane({ id: 'ward', kind: 'flow', points: [[doorX, hz + 0.8], [doorX, 2.6], [0, 2.6], [3.8, 2.6], [3.8, -3.2]], width: 0.8, weight: 0.4 });

  // --- Sister Amaryn's desk -----------------------------------------------------------------------
  const dx = 3.8;
  const dz = -5.5;
  P.solid(dx, 0, dz, 2.4, 0.95, 0.8, '#d8dcd4');
  P.box(dx, 0.95, dz, 2.5, 0.05, 0.9, '#4a7a70');
  P.box(dx - 0.6, 1.0, dz - 0.15, 0.5, 0.35, 0.05, '#20302c');
  P.glow(dx - 0.6, 1.04, dz - 0.12, 0.44, 0.27, 0.01, '#7ad0b0');
  P.box(dx + 0.5, 1.0, dz, 0.4, 0.08, 0.3, '#e8e4d0'); // the ledger
  P.box(dx + 0.95, 1.0, dz + 0.1, 0.3, 0.12, 0.22, '#9ab0aa'); // the mask tray
  P.sign('DUTY SISTER', dx, 1.6, dz + 0.42, 0, 0.18, { bg: '#1c2a28', ink: '#d8f4ec' });
  P.anchor('npc:amaryn', dx, dz - 0.75, 0, 1);
  P.anchor('amaryn', dx, dz + 1.25, Math.PI, 1.7);

  // --- Three curtained bays along the east wall ---------------------------------------------------
  const bayDepth = 3.3;
  const bayX0 = hx - 3.6;
  const bayZ0 = -hz + 0.3;
  const bayCentres = [];
  for (let i = 0; i < bays; i++) {
    const z0 = bayZ0 + i * (bayDepth + 0.3);
    const zc = z0 + bayDepth / 2;
    bayCentres.push(zc);
    // Partitions between bays (solid lower panel, rail above).
    P.span(bayX0, z0 - 0.05, hx, z0, 0, 1.9, '#c8d4ce');
    P.span(bayX0, z0 + bayDepth, hx, z0 + bayDepth + 0.05, 0, 1.9, '#c8d4ce');
    P.block(bayX0, z0 - 0.1, hx, z0 + 0.05);
    // Rail.
    P.span(bayX0, z0, bayX0 + 0.04, z0 + bayDepth, 2.3, 0.04, '#8a9a96');
    // The cot, a cabinet, a drip stand.
    P.solid(hx - 1.2, 0, zc, 1.0, 0.55, 2.0, '#b8c4be');
    P.box(hx - 1.2, 0.55, zc, 0.95, 0.1, 1.95, '#e8ece8');
    P.box(hx - 1.2, 0.65, zc - 0.75, 0.6, 0.12, 0.35, '#f4f4ee');
    P.solid(hx - 0.35, 0, zc + 1.2, 0.5, 0.9, 0.5, '#8aa09a');
    P.cyl(hx - 2.0, 0, zc - 1.1, 0.02, 0.02, 1.8, '#9aa8a4', 6);
    P.box(hx - 2.0, 1.55, zc - 1.1, 0.16, 0.28, 0.08, '#c8e8f0');
    P.sign(`BAY ${i + 1}`, hx - 0.05, 2.2, zc, -Math.PI / 2, 0.22, { bg: '#1c2a28', ink: '#d8f4ec' });
    // Curtains: the outer bays drawn closed, the middle one drawn back to show the cot.
    const closed = i !== Math.floor(bays / 2);
    const folds = closed ? 9 : 3;
    const reach = closed ? bayDepth - 0.1 : 0.9;
    for (let f = 0; f < folds; f++) {
      const fz = z0 + 0.05 + (reach / folds) * (f + 0.5);
      P.box(bayX0 + (f % 2 ? 0.05 : -0.05), 0.25, fz, 0.05, 2.05, reach / folds + 0.04, f % 2 ? '#8ab8a8' : '#7aac9c');
    }
    if (closed) {
      P.block(bayX0 - 0.15, z0, bayX0 + 0.15, z0 + bayDepth);
      // Someone behind the curtain: a silhouette's feet below the hem.
      P.box(bayX0 + 0.5, 0, zc + 0.3, 0.3, 0.12, 0.2, '#2a2826');
    } else {
      P.block(bayX0 - 0.15, z0, bayX0 + 0.15, z0 + 0.95);
    }
  }
  const midBay = bayCentres[Math.floor(bays / 2)];
  P.anchor('bay', hx - 2.15, midBay + 0.3, Math.PI / 2, 1.2);

  // --- Odds and ends: water cooler, mask tray, plant, vents -------------------------------------
  P.solid(6.6, 0, hz - 0.5, 0.45, 1.05, 0.45, '#d8dcd8');
  P.cyl(6.6, 1.05, hz - 0.5, 0.17, 0.17, 0.42, '#8ac0d8', 10);
  P.solid(8.9, 0, hz - 0.6, 0.6, 0.45, 0.6, '#6a5a48');
  P.add(cylinder(0.05, 0.4, 1.0, 6), { position: [8.9, 0.45, hz - 0.6], color: '#4a7a3a' });
  P.add(cylinder(0.02, 0.3, 0.8, 5), { position: [8.9, 0.9, hz - 0.6], rotation: [0, 0.6, 0], color: '#5a8a48' });
  for (const [x, z] of [[-5, -3], [0, 3], [5, 3.5], [-5, 4]]) P.box(x, H - 0.06, z, 1.2, 0.05, 0.4, '#8a8c86');

  // --- Walk, lanes, view ------------------------------------------------------------------------------
  P.walk(-hx + 0.4, -hz + 0.4, hx - 0.4, hz - 0.4);
  P.walk(doorX - 1.1, hz - 0.5, doorX + 1.1, hz + 0.3);

  return P.finish({
    hemi: ['#f0fff8', '#7a8a80'],
    hemiScale: 1.5,
    fog: { color: '#a8b8b0', density: 0.006 },
    far: 400,
    ceilingY: H - 0.25,
    camera: { min: 1.6, max: 5, minPitch: -50, maxPitch: 60 },
    vantage: { pos: [hx - 1, H - 0.4, hz - 0.8], look: [-5, 0.8, -3] },
  });
}

// ------------------------------------------------------------------------------------------------
// Kessendine Gate (§7.2 #10): 40 × 20 m. The Ring Line platform on the south side, the gate line of
// turnstile lanes on the north side with the inspector, the permit booth and its queue, the mirror, and
// two clocks that disagree by three hours. Beyond the gate, the bright concourse you have not been let into.
// ------------------------------------------------------------------------------------------------
function buildCheckpoint(def, rng) {
  const P = makePlace(def, 'kessendine');
  const { pal } = P;
  const W = def.params?.width ?? 40;
  const D = def.params?.depth ?? 20;
  const H = 10;
  const hx = W / 2;
  const hz = D / 2;
  const gateZ = -3.4; // the gate line
  const lineZ = 1.6; // the brass sector line in the floor

  const worn = '#6a655c';
  const polished = '#d6d3ca';
  const ink = '#1f2a44';
  const blue = '#2b3a5c';

  // --- Floor: worn Ostrevane stone up to the brass line, polished Kessendine panels past it --------
  P.span(-hx, lineZ, hx, hz - 1.5, -0.2, 0.2, worn);
  P.span(-hx, -hz, hx, lineZ, -0.2, 0.2, polished);
  for (let x = -hx + 2; x < hx; x += 2) P.box(x, 0, (lineZ - hz) / 2, 0.02, 0.004, lineZ + hz, '#c4c0b6');
  for (let x = -hx + 1.5; x < hx; x += 3) P.box(x, 0, (lineZ + hz - 1.5) / 2, 0.04, 0.004, hz - 1.5 - lineZ, '#5a554c');
  P.box(0, 0, lineZ, W, 0.012, 0.12, '#c8a040'); // brass
  P.sign('KESSENDINE SECTOR LINE · OSTREVANE SECTOR LINE', 0, 0.02, lineZ + 0.35, 0, 0.2, { bg: '#6a655c', ink: '#c8a040', bold: true })
    .rotation.set(-Math.PI / 2, 0, 0);

  // --- Walls and ceiling -------------------------------------------------------------------------------
  // East and west: pale panels north of the line, grimy below it.
  for (const sx of [-1, 1]) {
    const x = sx * hx;
    P.span(x, -hz, x + sx * 0.3, lineZ, 0, H, '#e2dfd6');
    P.span(x, lineZ, x + sx * 0.3, hz - 3, 0, H, '#5d5850');
    P.span(x, -hz, x + sx * 0.3, hz - 3, 0, 0.3, ink);
    for (let z = -hz + 2; z < lineZ; z += 3) P.box(x - sx * 0.05, 0.3, z, 0.08, H - 0.6, 0.06, '#c9c6bd');
  }
  // Ceiling: coffered, with long panel lights.
  P.box(0, H, 0, W + 0.6, 0.3, D, '#cfccc3');
  for (let x = -hx + 4; x < hx; x += 8) P.box(x, H - 0.6, 0, 0.4, 0.6, D, '#bebbb2');
  for (let x = -hx + 8; x < hx; x += 8) for (let z = -hz + 2.5; z < hz - 2; z += 5) P.strip(x - 4, H - 0.65, z, 3.2, 0.05, 1.4, '#eef4ff');

  // --- The Ring Line platform (south) ------------------------------------------------------------
  const edgeZ = hz - 1.5;
  P.box(0, 0, edgeZ - 0.3, W, 0.01, 0.4, '#c8a020'); // the yellow line
  P.box(0, -1.4, edgeZ + 3.6, W + 80, 0.2, 7.2, '#24221e'); // trackbed
  P.span(-hx - 40, edgeZ, hx + 40, edgeZ + 0.2, -1.4, 1.4, '#4a463e'); // platform face
  for (const x of [-1.5, 1.5]) P.box(0, -1.25, edgeZ + 3.6 + x, W + 80, 0.12, 0.1, '#7a7468');
  P.span(-hx - 40, edgeZ + 7.2, hx + 40, edgeZ + 7.4, -1.4, H + 1.4, '#3a3630'); // far tunnel wall
  P.span(-hx - 40, edgeZ, hx + 40, edgeZ + 7.4, H - 1, 0.3, '#2e2b26'); // tunnel roof
  for (let x = -hx - 36; x < hx + 40; x += 6) P.strip(x, H - 1.1, edgeZ + 3.6, 2.4, 0.06, 0.2, '#ffe2b0');
  // The far wall carries the stop sign, the line map strip and posters.
  P.sign('RING LINE · STOP 6 · KESSENDINE GATE', -6, 3.4, edgeZ + 7.15, Math.PI, 0.7, { bg: '#1d1c1a', ink: '#f2d9a0' });
  P.board(['RING LINE  ·  OUTER', '1 CANTLE JUNCTION    2 EXCHANGE PLAZA', '3 MARROW REACH       4 GREENLIT TERRACES', '5 HASK BEND           6 KESSENDINE GATE  ◀',
    '7 VARROWFIELD · 8 THALE COMMONS · … 140'], 9, 3.0, edgeZ + 7.15, Math.PI, 6.5, { bg: '#1d1c1a', ink: '#f2d9a0', lineHeight: 30 });
  // Tunnel mouths beyond the hall's side walls (the walls stop above the platform).
  for (const sx of [-1, 1]) {
    P.span(sx * hx, hz - 3, sx * (hx + 0.3), edgeZ, 0, H, '#5d5850');
    P.span(sx * hx, edgeZ, sx * (hx + 0.3), edgeZ + 7.4, 4.6, H - 4.6, '#4a463e');
  }
  // Glow cards down the tunnels: the line goes on.
  for (const sx of [-1, 1]) {
    const card = new THREE.Mesh(P.own(new THREE.PlaneGeometry(7, 5)), P.own(new THREE.MeshBasicMaterial({ color: '#ffcf90', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })));
    card.position.set(sx * (hx + 38), 1.2, edgeZ + 3.6);
    card.rotation.y = -sx * Math.PI / 2;
    P.group.add(card);
  }
  P.anchor('rideHome', 0, edgeZ - 0.8, 0, 1.8);
  P.anchor('fromJunction', 1.5, edgeZ - 2.4, Math.PI, 1);
  P.sign('TRAINS TO CANTLE JUNCTION · 2 CR', 0, 2.6, edgeZ - 0.2, Math.PI, 0.3, { bg: '#1d1c1a', ink: '#f2d9a0', double: true });
  P.box(0, 2.15, edgeZ - 0.2, 0.08, 1.0, 0.08, '#3a3630');

  // --- The gate line -----------------------------------------------------------------------------------
  const lanes = 9;
  const laneW = 1.3;
  const gx0 = -((lanes - 1) / 2) * laneW;
  for (let i = 0; i <= lanes; i++) {
    const x = gx0 - laneW / 2 + i * laneW;
    P.box(x, 0, gateZ, 0.18, 1.05, 1.6, '#9aa0aa');
    P.glass(x, 1.6, gateZ, 1.6, 1.1, Math.PI / 2, '#d8e8f8');
    P.box(x, 1.05, gateZ, 0.22, 0.05, 1.6, ink);
    P.glow(x, 1.08, gateZ + 0.6, 0.12, 0.02, 0.12, i === Math.floor(lanes / 2) || i === Math.floor(lanes / 2) + 1 ? '#40d080' : '#d04040');
  }
  for (let i = 0; i < lanes; i++) {
    if (i === Math.floor(lanes / 2)) continue;
    const x = gx0 + i * laneW;
    P.box(x, 0.7, gateZ, laneW - 0.3, 0.06, 0.06, '#8a9098'); // closed arms
  }
  // The barrier blocks the whole line except the inspected lane.
  const open = gx0 + Math.floor(lanes / 2) * laneW;
  P.block(-hx, gateZ - 0.8, open - laneW / 2 + 0.05, gateZ + 0.8);
  P.block(open + laneW / 2 - 0.05, gateZ - 0.8, hx, gateZ + 0.8);
  // Glass screen from the barrier up to a banner beam.
  P.box(0, 5.6, gateZ, W, 0.6, 0.4, ink);
  P.sign('KESSENDINE', 0, 7.2, gateZ + 0.25, 0, 1.3, { bg: blue, ink: '#e8eefc' });
  P.sign('PERMIT HOLDERS · RESIDENTS · CLERKS OF THE ANNEX', 0, 6.05, gateZ + 0.25, 0, 0.34, { bg: ink, ink: '#c8d4f0' });
  // Banners.
  for (const x of [-15, -9, 9, 15]) {
    P.box(x, 4.2, gateZ - 0.4, 2.2, 4.8, 0.05, blue);
    P.box(x, 4.2, gateZ - 0.38, 0.16, 4.8, 0.05, '#c8a040');
  }

  // Two clocks over the gate: theirs and yours.
  const clockFace = (label, schedule) => P.canvasSign(320, 120, 2.6, 0, 0, 0, 0, (g, w, h, hour) => {
    g.fillStyle = '#10141e';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c8a040';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.fillStyle = '#9aa8c8';
    g.font = '600 24px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(label, w / 2, 34);
    g.fillStyle = schedule === 'kessendine' ? '#e8eefc' : '#f2d9a0';
    g.font = '700 58px ui-monospace, monospace';
    g.fillText(hour == null ? '--:--' : hhmm(hour), w / 2, 98);
  });
  const theirs = clockFace('KESSENDINE', 'kessendine');
  theirs.mesh.position.set(-5.6, 4.0, gateZ + 0.26);
  const yours = clockFace('OSTREVANE', 'ostrevane');
  yours.mesh.position.set(5.6, 4.0, gateZ + 0.26);
  P.box(-5.6, 3.45, gateZ + 0.2, 2.8, 1.1, 0.1, '#c8a040');
  P.box(5.6, 3.45, gateZ + 0.2, 2.8, 1.1, 0.1, '#c8a040');
  P.onUpdate((dt, t) => {
    theirs.redraw(Math.floor(scheduleHour(t, 'kessendine') * 60) / 60);
    yours.redraw(Math.floor(scheduleHour(t, 'ostrevane') * 60) / 60);
  });

  // The inspector's lectern beside the open lane.
  const ix = open + laneW / 2 + 1.1;
  const iz = gateZ + 1.2;
  P.solid(ix, 0, iz, 0.9, 1.15, 0.6, ink);
  P.box(ix, 1.15, iz, 1.0, 0.05, 0.7, '#c8a040');
  P.glow(ix - 0.15, 1.2, iz + 0.05, 0.4, 0.02, 0.28, '#9ac0ff');
  P.anchor('npc:inspector', ix, iz - 0.7, 0, 1);
  P.anchor('inspector', ix, iz + 1.1, Math.PI, 1.6);
  P.anchor('toConcourse', open, gateZ + 0.9, Math.PI, 1.5);
  P.anchor('fromConcourse', open, gateZ + 2.2, 0, 1);
  P.board(['ENTRY STANDARD', 'Day permit, dated today (local)', 'Tally card shown on request', 'Presentation: 55 or better', 'Masks may be worn. Masks are noted.'],
    open - 3.0, 2.2, gateZ + 0.2, 0, 2.0, { bg: ink, ink: '#e8eefc', lineHeight: 26 });

  // --- The permit booth and its queue ------------------------------------------------------------------
  const bx = -13.5;
  const bz = gateZ + 0.6;
  P.solid(bx, 0, bz, 5, 1.1, 1.6, ink);
  P.box(bx, 1.1, bz, 5, 1.5, 1.6, '#c9c6bd');
  P.glass(bx, 1.85, bz + 0.81, 4.6, 1.3, 0, '#d8e8f8');
  P.box(bx, 2.6, bz, 5.2, 0.3, 1.8, ink);
  P.sign('DAY PERMITS · 8 CR', bx, 3.15, bz + 0.81, 0, 0.42, { bg: blue, ink: '#e8eefc' });
  P.sign('VALID UNTIL 24:00 KESSENDINE TIME · 3 CR WITH AN EMPLOYEE PASS', bx, 2.5, bz + 0.91, 0, 0.14, { bg: ink, ink: '#c8d4f0' });
  for (const k of [-1.4, 0, 1.4]) {
    P.box(bx + k, 1.1, bz - 0.2, 0.5, 0.7, 0.3, '#3d3d45'); // clerks behind the glass
    P.box(bx + k, 1.75, bz - 0.2, 0.22, 0.25, 0.22, '#b89878');
    P.glow(bx + k, 1.12, bz + 0.6, 0.6, 0.02, 0.2, '#e8eefc');
  }
  P.anchor('permitBooth', bx, bz + 1.5, Math.PI, 1.7);
  // Stanchions and ropes for a serpentine line.
  const queue = [[bx, bz + 1.5], [bx, bz + 3.0], [bx + 3.5, bz + 3.0], [bx + 3.5, bz + 4.4], [bx - 1.2, bz + 4.4], [bx - 1.2, bz + 5.8], [bx + 5, bz + 5.8], [bx + 5, bz + 7.4]];
  for (const [k, z] of [[-2, 2.3], [-2, 3.7], [-2, 5.1], [-2, 6.5]]) {
    for (let x = bx - 2.2; x <= bx + 5.8; x += 2) {
      P.cyl(x, 0, bz + z, 0.04, 0.04, 0.95, '#c8a040', 6);
      P.cyl(x, 0, bz + z, 0.16, 0.16, 0.04, '#c8a040', 8);
    }
    P.box(bx + 1.8, 0.82, bz + z, 8, 0.03, 0.03, '#7a2a30');
  }
  P.lane({ id: 'permitBooth', kind: 'queue', points: queue, width: 0.5, weight: 1, slots: 22 });

  // --- The mirror -----------------------------------------------------------------------------------
  const mx = -7.4;
  const mz = gateZ + 0.5;
  P.box(mx, 0, mz, 1.3, 2.3, 0.12, '#c8a040');
  P.glow(mx, 0.12, mz + 0.07, 1.1, 2.06, 0.01, '#9aa4b0');
  // A faint, stand-in reflection: a darker figure-shaped smudge that is nobody in particular.
  P.glow(mx, 0.2, mz + 0.08, 0.42, 1.55, 0.005, '#7a8490');
  P.glow(mx, 1.6, mz + 0.085, 0.22, 0.26, 0.005, '#848c98');
  P.sign('PRESENT YOURSELF AS YOU WOULD BE SEEN', mx, 2.55, mz + 0.07, 0, 0.13, { bg: ink, ink: '#c8d4f0' });
  P.anchor('mirror', mx, mz + 1.2, Math.PI, 1.5);

  // --- Benches on the Ostrevane side, a census sign, a kiosk shutter -----------------------------------
  bench(P, 12, 5.0, 4, 0, { seat: '#6a5a48', frame: '#3a3632' });
  bench(P, 12, 7.2, 4, Math.PI, { seat: '#6a5a48', frame: '#3a3632' });
  P.board([`DAY PERMITS ISSUED TODAY  ${Number(def.census?.value ?? 41000).toLocaleString('en-US')}`, 'REFUSED AT THE LINE       2,311', 'MOST COMMON REASON         COLLAR'],
    hx - 0.35, 3.2, 3.6, -Math.PI / 2, 4.2, { bg: '#1d1c1a', ink: '#f2d9a0', lineHeight: 30 });
  P.box(hx - 0.4, 0, -1.0, 0.5, 2.6, 3.0, '#5a5650');
  P.sign('TEA · CLOSED', hx - 0.66, 2.3, -1.0, -Math.PI / 2, 0.28, { bg: '#3a3630', ink: '#c8b890' });

  // --- Beyond the gate: the concourse you can see but not reach -------------------------------------
  const cz = -hz;
  P.span(-hx, cz - 40, hx, cz, -0.2, 0.2, '#dedbd2');
  P.span(-hx - 30, cz - 40, -hx, cz, -0.2, 0.2, '#dedbd2');
  P.span(hx, cz - 40, hx + 30, cz, -0.2, 0.2, '#dedbd2');
  // The north wall is a great arch: frame it, leave it open.
  P.span(-hx, cz - 0.3, -6, cz, 0, H, '#e2dfd6');
  P.span(6, cz - 0.3, hx, cz, 0, H, '#e2dfd6');
  P.span(-6, cz - 0.3, 6, cz, 8, H - 8, '#e2dfd6');
  P.box(0, 7.6, cz + 0.1, 12.4, 0.4, 0.4, '#c8a040');
  // Concourse interior: pale pillars, planters, banners, a lit far wall.
  for (let z = cz - 6; z > cz - 40; z -= 8) {
    for (const x of [-12, 12]) {
      P.cyl(x, 0, z, 0.6, 0.7, 22, '#e8e5dc', 12);
      P.box(x, 0, z + 2, 2.2, 0.8, 1.0, '#6a7a5a');
      P.add(cylinder(0.1, 0.8, 1.6, 6), { position: [x, 0.8, z + 2], color: '#4a6a3a' });
    }
    P.box(0, 14, z, 2.4, 6, 0.06, blue);
  }
  P.box(0, 0, cz - 40, 70, 24, 0.3, '#f2f0ea');
  P.strip(0, 22, cz - 20, 4, 0.08, 40, '#f4f8ff');
  P.glow(0, 6, cz - 39.8, 30, 8, 0.05, '#fbfaf4');
  P.sign('KESSENDINE CONCOURSE · RECORDS ANNEX →', 0, 9.5, cz - 39.6, 0, 1.0, { bg: blue, ink: '#e8eefc' });
  P.farLanes.push({ from: [-18, 0, cz - 10], to: [18, 0, cz - 10], width: 4, count: q(40) });
  P.farLanes.push({ from: [-18, 0, cz - 26], to: [18, 0, cz - 30], width: 6, count: q(70) });

  // --- Walk and lanes ---------------------------------------------------------------------------------
  P.walk(-hx + 0.4, gateZ + 0.85, hx - 0.4, edgeZ - 0.3);
  P.walk(open - laneW / 2 + 0.2, gateZ - 0.2, open + laneW / 2 - 0.2, gateZ + 1);
  // Through the gate: from the platform, past the inspector, into the concourse.
  for (const x of [open - 0.2, open + 0.2]) {
    P.lane({ id: `through${x < open ? 'In' : 'Out'}`, kind: 'flow', points: [[x + (x < open ? -6 : 6), edgeZ - 0.8], [x, gateZ + 2.5], [x, gateZ - 2], [x * 0.5, cz - 6], [x * 0.5, cz - 30]], width: 0.8, weight: 1 });
  }
  P.lane({ id: 'platform', kind: 'flow', points: [[-hx + 1, edgeZ - 1.4], [hx - 1, edgeZ - 1.4]], width: 1.6, weight: 0.8 });
  P.lane({ id: 'waiting', kind: 'loiter', points: [[11, 4.6], [12.5, 4.6], [13, 7.6], [11.4, 7.6], [-3, 6.8], [4, 7.4], [-17, 6.6], [17.5, 1.2]], width: 0.4, weight: 0.6 });
  P.lane({ id: 'inside', kind: 'flow', points: [[-16, cz - 4], [16, cz - 4]], width: 2, weight: 0.6 });

  P.light('#e8eefc', 0.8, 30, 0, 7, -1);

  return P.finish({
    hemi: ['#eef4ff', '#8a8478'],
    hemiScale: 1.5,
    fog: { color: '#c8ccd2', density: 0.006 },
    far: 600,
    ceilingY: H - 0.8,
    camera: { min: 1.6, max: 7, minPitch: -55, maxPitch: 70 },
    vantage: { pos: [hx - 2, 7.5, edgeZ - 1], look: [-4, 1.5, gateZ - 2] },
  });
}
