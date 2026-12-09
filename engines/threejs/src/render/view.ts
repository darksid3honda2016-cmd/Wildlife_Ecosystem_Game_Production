import * as THREE from 'three';
import { restorationProgress, growthOf, daylight, companionVisualGlow, type World } from '../sim/world';
import type { ObjectDef } from '../sim/worldDef';
import foxSprite from '../../../../assets_export/sprites/fox_top.png';
import heronSprite from '../../../../assets_export/sprites/heron_top.png';
import owlSprite from '../../../../assets_export/sprites/owl_top.png';
import frogSprite from '../../../../assets_export/sprites/frog_top.png';
import squirrelSprite from '../../../../assets_export/sprites/squirrel_top.png';
import rabbitSprite from '../../../../assets_export/sprites/rabbit_top.png';
import deerSprite from '../../../../assets_export/sprites/deer_top.png';
import playerSprite from '../../../../assets_export/sprites/player_top.png';
import crythynSprite from '../../../../assets_export/sprites/crythyn_top.png';
import bfMonarch from '../../../../assets_export/sprites/butterfly_monarch_top.png';
import bfMorpho from '../../../../assets_export/sprites/butterfly_morpho_top.png';
import bfSwallowtail from '../../../../assets_export/sprites/butterfly_swallowtail_top.png';
import bfPeacock from '../../../../assets_export/sprites/butterfly_peacock_top.png';
import bfTiger from '../../../../assets_export/sprites/butterfly_tiger_top.png';
const BUTTERFLY_VARIANTS = [bfMonarch, bfMorpho, bfSwallowtail, bfPeacock, bfTiger];
import type { Shape } from '../sim/worldDef';

const VIEW_SHORT = 16; // world meters visible along the shorter screen side

const C = {
  meadow: 0x6aa84f, forest: 0x3d6e35, path: 0xc2a878, degraded: 0x8a7350, water: 0x3f86c6, waterRim: 0x8cc4e8,
  tree: 0x24502a, trunk: 0x4a3520, bush: 0x2f6a2c, rock: 0x8a8a84, log: 0x6b4a2b, oak: 0x1f5e3a, oakRing: 0xe8d27a,
  player: 0x2b6cd6, rabbit: 0xd8c8a8, berry: 0xc22b4a, seed: 0xd9b440, depleted: 0x6b5a2a, highlight: 0xffffff,
};
const FLOWER_COLORS = [0xf2e15b, 0xe86fb0, 0xffffff, 0xa87be0];

/** Top-down orthographic view. Sim (x,y) → render (x,y); camera looks down -z. Layering via z. */
export function createView(world: World) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x24401f);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.z = 10;
  const mats = new Map<number, THREE.MeshBasicMaterial>();
  const mat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, m = new THREE.MeshBasicMaterial({ color: c })); return m; };

  const add = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rot = 0, material?: THREE.Material) => {
    const m = new THREE.Mesh(geo, material ?? mat(color)); m.position.set(x, y, z); m.rotation.z = rot; scene.add(m); return m;
  };
  const circle = (r: number, color: number, x: number, y: number, z: number, seg = 24) => add(new THREE.CircleGeometry(r, seg), color, x, y, z);
  const shape = (s: Shape, color: number, z: number) => s.kind === 'circle'
    ? circle(s.r ?? 0, color, s.x, s.y, z, 48)
    : add(new THREE.PlaneGeometry(s.w ?? 0, s.h ?? 0), color, s.x, s.y, z, s.rot ?? 0);

  const def = world.def, b = def.bounds;
  add(new THREE.PlaneGeometry(b.maxX - b.minX, b.maxY - b.minY), C[def.baseZone], (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 0);
  // Restorable zones get their own material so the color can shift as they recover.
  const restorable: { id: string; mat: THREE.MeshBasicMaterial; stubs: THREE.Mesh[] }[] = [];
  def.zones.forEach((zn, i) => {
    const z = 0.01 + i * 0.001;
    if (zn.type === 'water') { const rim = { ...zn.shape, r: (zn.shape.r ?? 0) + 0.4 }; shape(rim, C.waterRim, z); shape(zn.shape, C.water, z + 0.0005); }
    else if (zn.restoration) {
      const m = shape(zn.shape, C[zn.type], z);
      const own = new THREE.MeshBasicMaterial({ color: C[zn.type] }); m.material = own;
      restorable.push({ id: zn.id, mat: own, stubs: [] });
    }
    else shape(zn.shape, C[zn.type], z);
  });
  const DEGRADED = new THREE.Color(C.degraded), RESTORED = new THREE.Color(0x7cbf5a);

  // Deterministic decoration so the layout looks the same every load.
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const zn of def.zones) if (zn.type === 'degraded') {
    const entry = restorable.find(e => e.id === zn.id);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (zn.shape.r ?? 0) * 0.9;
      const stub = add(new THREE.PlaneGeometry(0.08, 0.5), 0x5a4a30, zn.shape.x + Math.cos(a) * r, zn.shape.y + Math.sin(a) * r, 0.05, rnd() * Math.PI);
      entry?.stubs.push(stub);
    }
  }
  // Per-object meshes that reflect food stock: flower blooms (hidden as eaten) and bush tint.
  const flowerDots = new Map<number, THREE.Mesh[]>();
  const bushMeshes = new Map<number, THREE.Mesh>();
  const BUSH_EATEN = new THREE.Color(0x8a7a40), BUSH_FULL = new THREE.Color(C.bush);
  let objIndex = 0;
  const drawObject = (o: ObjectDef) => {
    const idx = objIndex++;
    switch (o.type) {
      case 'tree': circle(o.r * 0.35, C.trunk, o.x, o.y, 0.1); circle(o.r, C.tree, o.x, o.y, 0.4); circle(o.r * 0.6, 0x2e6334, o.x - o.r * 0.15, o.y + o.r * 0.15, 0.41); break;
      case 'landmark_oak': circle(o.r + 0.25, C.oakRing, o.x, o.y, 0.39, 48); circle(o.r, C.oak, o.x, o.y, 0.4, 48); circle(o.r * 0.6, 0x2a7448, o.x - 0.3, o.y + 0.3, 0.41); break;
      case 'rock': circle(o.r, C.rock, o.x, o.y, 0.1, 7); circle(o.r * 0.55, 0xa3a39c, o.x - o.r * 0.2, o.y + o.r * 0.2, 0.11, 7); break;
      case 'bush': { const m = add(new THREE.CircleGeometry(o.r, 12), 0, o.x, o.y, 0.08, 0, new THREE.MeshBasicMaterial({ color: C.bush })); bushMeshes.set(idx, m); break; }
      case 'chest': add(new THREE.PlaneGeometry(o.r * 1.6, o.r * 1.1), 0x8a5a2b, o.x, o.y, 0.1, 0); add(new THREE.PlaneGeometry(o.r * 1.6, o.r * 0.2), 0xd9b440, o.x, o.y, 0.11, 0); break;
      case 'ore': circle(o.r, 0x4a3030, o.x, o.y, 0.1, 6); circle(o.r * 0.45, 0xff5a1f, o.x, o.y, 0.11, 6); break;
      case 'log': add(new THREE.PlaneGeometry(o.r * 2.4, o.r * 0.6), C.log, o.x, o.y, 0.08, 0.5); break;
      case 'flowers':
        { const dots: THREE.Mesh[] = []; for (let i = 0; i < 9; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * o.r; dots.push(circle(0.12, FLOWER_COLORS[i % 4], o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, 0.06, 8)); } flowerDots.set(idx, dots); }
        break;
    }
  };
  def.objects.forEach(drawObject);
  const grazeMeshes = new Map<string, THREE.Mesh>();
  // Night: a translucent blue layer above the world (HUD is HTML, unaffected).
  const night = add(new THREE.PlaneGeometry(1, 1), 0, 0, 0, 0.95, 0, new THREE.MeshBasicMaterial({ color: 0x1a2350, transparent: true, opacity: 0 }));
  let drawnObjects = def.objects.length;
  const sprouts = new Map<string, THREE.Group[]>(); // zone id → one group per planting

  // Build sites: dashed outline + stake before building; hide structure after.
  const sites = def.buildSites.map(s => {
    const marker = new THREE.Group();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const d = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.1), mat(0xf5e6b8)); d.position.set(s.x + Math.cos(a) * 1.3, s.y + Math.sin(a) * 1.3, 0.07); d.rotation.z = a + Math.PI / 2; marker.add(d); }
    const stake = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.6), mat(0x7a5a30)); stake.position.set(s.x, s.y, 0.08); marker.add(stake);
    scene.add(marker);
    const hide = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), mat(0x6b4a2b)); floor.position.set(s.x, s.y, 0.07);
    const roofL = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.35), mat(0x4e6b2e)); roofL.position.set(s.x, s.y + 0.7, 0.45);
    const roofR = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.35), mat(0x5d7d36)); roofR.position.set(s.x, s.y - 0.7, 0.45);
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.18), mat(0x1f1a12)); slit.position.set(s.x, s.y + 1.3, 0.46);
    hide.add(floor, roofL, roofR, slit); hide.visible = false; scene.add(hide);
    return { s, marker, hide, roof: [roofL, roofR] };
  });
  const roofSeeThrough = new THREE.MeshBasicMaterial({ color: 0x4e6b2e, transparent: true, opacity: 0.35 });

  const RES_LOOK: Record<string, { base: number; baseR: number; dot: number; empty: number }> = {
    berries: { base: C.bush, baseR: 0.7, dot: C.berry, empty: C.depleted },
    seeds: { base: 0x9fb84a, baseR: 0.6, dot: C.seed, empty: 0x8a8a5a },
    sticks: { base: 0x5a4024, baseR: 0.55, dot: 0xa0784a, empty: 0x4a3a2a },
  };
  const resources = world.resources.map(r => {
    const look = RES_LOOK[r.kind] ?? RES_LOOK.berries;
    const base = circle(look.baseR, look.base, r.pos.x, r.pos.y, 0.09, 14);
    const dots = [0, 1, 2, 3, 4].map(i => r.kind === 'sticks'
      ? add(new THREE.PlaneGeometry(0.7, 0.09), look.dot, r.pos.x + Math.cos(i * 1.26) * 0.15, r.pos.y + Math.sin(i * 1.26) * 0.15, 0.1, i * 0.7)
      : circle(0.13, look.dot, r.pos.x + Math.cos(i * 1.26) * 0.38, r.pos.y + Math.sin(i * 1.26) * 0.38, 0.1, 10));
    (base as any).look = look;
    const ring = add(new THREE.RingGeometry(0.85, 0.97, 32), C.highlight, r.pos.x, r.pos.y, 0.12);
    ring.visible = false;
    return { r, base, dots, ring, initial: r.amount };
  });

  // Player: blue ring (always readable) + character sprite (Rodin model, top-down) turned to heading.
  const player = add(new THREE.RingGeometry(PLAYER_R + 0.02, PLAYER_R + 0.12, 32), 0, 0, 0, 0.5, 0, new THREE.MeshBasicMaterial({ color: C.player }));
  const playerTex = new THREE.TextureLoader().load(playerSprite); playerTex.colorSpace = THREE.SRGBColorSpace;
  const playerDir = add(new THREE.PlaneGeometry(1.0, 1.0), 0, 0, 0, 0.51, 0, new THREE.MeshBasicMaterial({ map: playerTex, transparent: true }));
  let playerFace = { x: 0, y: 1 };
  // Crythyn companion: cyan halo (glows toward undiscovered species) + sprite.
  const crHalo = add(new THREE.CircleGeometry(1, 32), 0, 0, 0, 0.48, 0, new THREE.MeshBasicMaterial({ color: 0x66d9ff, transparent: true, opacity: 0.12 }));
  const crTex = new THREE.TextureLoader().load(crythynSprite); crTex.colorSpace = THREE.SRGBColorSpace;
  const crBody = add(new THREE.PlaneGeometry(0.9, 0.9), 0, 0, 0, 0.49, 0, new THREE.MeshBasicMaterial({ map: crTex, transparent: true }));
  let crLast = { ...world.companionPos }, crFace = { x: 0, y: 1 };
  /** Procedural step for top-down sprites (walk cycles are hidden from above): bob scale + sway. */
  const step = (speed: number, phase: number) => {
    if (speed < 0.2) return { scale: 1, sway: 0 };
    const t = (performance.now() / 1000) * (4 + speed * 2.2) + phase;
    return { scale: 1 + 0.07 * Math.abs(Math.sin(t)), sway: 0.09 * Math.sin(t) };
  };
  // Presentation only (engine-specific): body size/color per species.
  const LOOK: Record<string, { r: number; body: number; head: number }> = {
    rabbit: { r: 0.3, body: C.rabbit, head: 0xeee2cc },
    deer: { r: 0.55, body: 0x9a6a3c, head: 0xc8a07a },
    fox: { r: 0.4, body: 0xd8641e, head: 0xf2efe6 },
    butterfly: { r: 0.1, body: 0x1a1a1a, head: 0x1a1a1a },
    frog: { r: 0.22, body: 0x4f9a3a, head: 0x9fd36a },
    heron: { r: 0.45, body: 0x8a96a8, head: 0xf2f2f2 },
    squirrel: { r: 0.25, body: 0xa0522d, head: 0xd9a066 },
    owl: { r: 0.38, body: 0x6b5236, head: 0xe0c89a },
  };
  const WING_COLORS = [0xf5a623, 0x7fc8ff, 0xffe066, 0xe87de8];
  // Top-down sprites rendered from Blender/Rodin models (nose = +Y). Side length in meters.
  const SPRITES: Record<string, { url: string; size: number }> = {
    fox: { url: foxSprite, size: 1.8 }, heron: { url: heronSprite, size: 1.8 }, owl: { url: owlSprite, size: 1.3 }, frog: { url: frogSprite, size: 0.7 }, squirrel: { url: squirrelSprite, size: 1.1 }, rabbit: { url: rabbitSprite, size: 1.1 }, deer: { url: deerSprite, size: 2.2 },
  };
  BUTTERFLY_VARIANTS.forEach((url, i) => (SPRITES[`butterfly_${i}`] = { url, size: 0.8 }));
  const texLoader = new THREE.TextureLoader();
  const spriteMats = new Map<string, THREE.MeshBasicMaterial>();
  const spriteMat = (id: string) => {
    let m = spriteMats.get(id);
    if (!m) { const t = texLoader.load(SPRITES[id].url); t.colorSpace = THREE.SRGBColorSpace; spriteMats.set(id, m = new THREE.MeshBasicMaterial({ map: t, transparent: true })); }
    return m;
  };
  let visN = 0;
  const makeVis = (c: (typeof world.creatures)[number]) => {
    const i = visN++;
    const look = LOOK[c.species.id] ?? { r: 0.35, body: 0xff00ff, head: 0xffffff };
    const spr = SPRITES[c.species.id];
    const body = spr
      ? add(new THREE.PlaneGeometry(spr.size, spr.size), 0, c.pos.x, c.pos.y, 0.2, 0, spriteMat(c.species.id))
      : circle(look.r, look.body, c.pos.x, c.pos.y, 0.2);
    const head = circle(look.r * 0.45, look.head, c.pos.x, c.pos.y, 0.21, 12);
    head.visible = !spr;
    const ring = add(new THREE.RingGeometry(look.r + 0.08, look.r + 0.16, 24), 0, 0, 0, 0.19, 0, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, 0, 0, 0.5], 3));
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xffff00 }));
    line.visible = false; scene.add(line);
    // Butterflies: two flapping wings (scaled on x) around a tiny body.
    // Butterflies: one sprite variant each (flap = width squeeze in render).
    const bfKey = `butterfly_${i % BUTTERFLY_VARIANTS.length}`;
    const wings = c.species.movement.flies ? [add(new THREE.PlaneGeometry(0.8, 0.8), 0, c.pos.x, c.pos.y, 0.6, 0, spriteMat(bfKey))] : [];
    if (c.species.movement.flies) { body.visible = false; head.visible = false; }
    return { c, body, head, ring, line, wings, r: look.r, last: { x: c.pos.x, y: c.pos.y }, face: { x: 0, y: 1 }, phase: i * 1.7 };
  };
  const creatures = world.creatures.map(makeVis);
  let clock = 0;
  const stateColor: Record<string, number> = {
    idle: 0xffffff, roam: 0x88ccff, seek_food: 0x9be36b, feed: 0x3fbf3f, seek_water: 0x7fd4ff, drink: 0x2f8fff,
    seek_rest: 0xd9b3ff, rest: 0x9a6ad9, alert: 0xffdd33, flee: 0xff3333, return: 0xff9f40,
    investigate: 0xffffff, stalk: 0xff7a00, hunt_attempt: 0xff0055,
  };
  /** States always shown with a ring so players can read predator-prey moments. */
  const LOUD = new Set(['alert', 'flee', 'stalk', 'hunt_attempt']);
  let debug = false;

  let halfW = 8, halfH = 8, lastW = -1, lastH = -1;
  function resize() {
    // Hidden/backgrounded tabs can report a 0x0 window: fall back to 16:9 until a real size arrives.
    lastW = innerWidth; lastH = innerHeight;
    const a = innerWidth && innerHeight ? innerWidth / innerHeight : 16 / 9;
    halfW = (a >= 1 ? VIEW_SHORT * a : VIEW_SHORT) / 2; halfH = (a >= 1 ? VIEW_SHORT : VIEW_SHORT / a) / 2;
    cam.left = -halfW; cam.right = halfW; cam.top = halfH; cam.bottom = -halfH;
    cam.updateProjectionMatrix();
    if (innerWidth && innerHeight) renderer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', resize); resize();
  // Keep camera inside world bounds where the world is larger than the view.
  const clampCam = (v: number, min: number, max: number, half: number) => max - min <= half * 2 ? (min + max) / 2 : Math.min(max - half, Math.max(min + half, v));
  cam.position.x = clampCam(world.player.x, b.minX, b.maxX, halfW); cam.position.y = clampCam(world.player.y, b.minY, b.maxY, halfH);

  return {
    cam, scene,
    setDebug(on: boolean) { debug = on; },
    render(dt: number, nearId: string | null) {
      // Catch size changes that fire no resize event (mobile toolbars, tab shown).
      if (innerWidth !== lastW || innerHeight !== lastH) resize();
      player.position.set(world.player.x, world.player.y, 0.5);
      const sp = Math.hypot(world.playerVel.x, world.playerVel.y);
      if (sp > 0.2) playerFace = { x: world.playerVel.x / sp, y: world.playerVel.y / sp };
      playerDir.position.set(world.player.x, world.player.y, 0.51);
      {
        const cp = world.companionPos, mx = cp.x - crLast.x, my = cp.y - crLast.y, md = Math.hypot(mx, my);
        if (md > 1e-3) crFace = { x: mx / md, y: my / md };
        crLast = { ...cp };
        const g = companionVisualGlow(world), pulse = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * (2 + g * 6));
        crHalo.position.set(cp.x, cp.y, 0.96); // above night overlay so it glows in the dark const hr = 0.55 + 0.5 * g; crHalo.scale.set(hr, hr, 1);
        (crHalo.material as THREE.MeshBasicMaterial).opacity = 0.12 + g * (0.25 + 0.25 * pulse);
        const cst = step(md * 60, 2.1);
        crBody.position.set(cp.x, cp.y, 0.49); crBody.rotation.z = Math.atan2(-crFace.x, crFace.y) + cst.sway; crBody.scale.set(cst.scale, cst.scale, 1);
      }
      const pst = step(sp, 0);
      playerDir.rotation.z = Math.atan2(-playerFace.x, playerFace.y) + pst.sway;
      playerDir.scale.set(pst.scale, pst.scale, 1);
      (playerDir.material as THREE.MeshBasicMaterial).opacity = world.hidden ? 0.6 : 1;
      const k = 1 - Math.exp(-6 * dt);
      cam.position.x += (clampCam(world.player.x, b.minX, b.maxX, halfW) - cam.position.x) * k;
      cam.position.y += (clampCam(world.player.y, b.minY, b.maxY, halfH) - cam.position.y) * k;
      clock += dt;
      // Population changes: add visuals for newcomers, remove visuals of animals that left.
      for (const c of world.creatures) if (!creatures.some(cr => cr.c === c)) creatures.push(makeVis(c));
      for (let j = creatures.length - 1; j >= 0; j--) if (!world.creatures.includes(creatures[j].c)) {
        const cr = creatures[j]; scene.remove(cr.body, cr.head, cr.ring, cr.line, ...cr.wings); creatures.splice(j, 1);
      }
      for (const cr of creatures) {
        const { c, body, head, ring, line, r, wings } = cr;
        // Face movement direction (head offset); keep last facing when still.
        const mx = c.pos.x - cr.last.x, my = c.pos.y - cr.last.y, md = Math.hypot(mx, my);
        if (md > 1e-3) { cr.face.x = mx / md; cr.face.y = my / md; }
        cr.last.x = c.pos.x; cr.last.y = c.pos.y;
        if (wings.length) {
          // Flap fast when flying, slow when feeding/resting; small bob.
          const still = c.state === 'feed' || c.state === 'rest';
          const flap = Math.abs(Math.sin(clock * (still ? 3 : 18) + cr.phase));
          const bob = still ? 0 : Math.sin(clock * 4 + cr.phase) * 0.08;
          body.position.set(c.pos.x, c.pos.y + bob, 0.61);
          wings.forEach(w => { w.position.set(c.pos.x, c.pos.y + bob, 0.6); w.scale.set(0.35 + flap * 0.65, 1, 1); w.rotation.z = Math.atan2(-cr.face.x, cr.face.y); });
          ring.position.set(c.pos.x, c.pos.y, 0.59);
          ring.visible = debug;
          (ring.material as THREE.MeshBasicMaterial).color.setHex(stateColor[c.state] ?? 0xffffff);
          continue;
        }
        body.position.set(c.pos.x, c.pos.y, 0.2);
        if (SPRITES[c.species.id]) {
          const st = step(md * 60, cr.phase);
          body.rotation.z = Math.atan2(-cr.face.x, cr.face.y) + st.sway;
          body.scale.set(st.scale, st.scale, 1);
        }
        head.position.set(c.pos.x + cr.face.x * r * 0.75, c.pos.y + cr.face.y * r * 0.75, 0.21);
        ring.position.set(c.pos.x, c.pos.y, 0.19);
        ring.visible = debug || LOUD.has(c.state);
        (ring.material as THREE.MeshBasicMaterial).color.setHex(stateColor[c.state] ?? 0xffffff);
        const lineTo = c.quarry && (c.state === 'stalk' || c.state === 'hunt_attempt' || c.state === 'investigate') ? c.quarry.pos
          : c.state.startsWith('seek') ? c.target : null;
        line.visible = debug && !!lineTo;
        if (line.visible) {
          const a = line.geometry.attributes.position as THREE.BufferAttribute;
          a.setXYZ(0, c.pos.x, c.pos.y, 0.5); a.setXYZ(1, lineTo!.x, lineTo!.y, 0.5); a.needsUpdate = true;
          (line.material as THREE.LineBasicMaterial).color.setHex(stateColor[c.state]);
        }
      }
      for (const { r, base, dots, ring, initial } of resources) {
        dots.forEach((d, i) => (d.visible = i < Math.ceil(5 * r.amount / Math.max(1, initial))));
        const look = (base as any).look;
        base.material = mat(r.amount > 0 ? look.base : look.empty);
        ring.visible = r.id === nearId;
      }
      // Restoration: patch color shifts toward meadow, dead stubs disappear, sprouts mark plantings.
      for (const e of restorable) {
        const p = restorationProgress(world, e.id);
        e.mat.color.copy(DEGRADED).lerp(RESTORED, p);
        e.stubs.forEach((s, i) => (s.visible = i / e.stubs.length >= p));
        const spots = world.plantings[e.id] ?? [];
        const groups = sprouts.get(e.id) ?? [];
        for (let i = groups.length; i < spots.length; i++) {
          // Sprout cluster as a group centered on the planting, scaled by growth.
          const g = new THREE.Group(); g.position.set(spots[i].x, spots[i].y, 0.06);
          for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.16, 8), mat(0x3f9a3a)); m.position.set(Math.cos(k * 1.26) * 0.3, Math.sin(k * 1.26) * 0.3, 0); g.add(m); }
          const c = new THREE.Mesh(new THREE.CircleGeometry(0.12, 8), mat(0x9be36b)); c.position.z = 0.005; g.add(c);
          scene.add(g); groups.push(g);
        }
        sprouts.set(e.id, groups);
        const zone = def.zones.find(z => z.id === e.id)!;
        groups.forEach((g, i) => { const s = 0.25 + 0.75 * growthOf(world, zone, spots[i]); g.scale.set(s, s, 1); });
      }
      while (drawnObjects < def.objects.length) drawObject(def.objects[drawnObjects++]);
      // Food stock visuals.
      for (const [i, dots] of flowerDots) { const n = Math.ceil(dots.length * world.food.objectStock(i)); dots.forEach((d, k) => (d.visible = k < n)); }
      for (const [i, m] of bushMeshes) (m.material as THREE.MeshBasicMaterial).color.copy(BUSH_FULL).lerp(BUSH_EATEN, 1 - world.food.objectStock(i));
      // Grazed grass: soft worn patches under zones (z between ground and zones), fading as they regrow.
      const cellSize = world.food.cfg.grassCell;
      for (const [key, m] of grazeMeshes) if (!world.food.grass.has(key)) m.visible = false;
      for (const [key, stock] of world.food.grass) {
        let m = grazeMeshes.get(key);
        if (!m) {
          const [cx, cy] = key.split(',').map(Number);
          m = add(new THREE.CircleGeometry(cellSize * 0.6, 20), 0, (cx + 0.5) * cellSize, (cy + 0.5) * cellSize, 0.005, 0, new THREE.MeshBasicMaterial({ color: 0xbda856, transparent: true, opacity: 0 }));
          grazeMeshes.set(key, m);
        }
        m.visible = true;
        (m.material as THREE.MeshBasicMaterial).opacity = (1 - stock) * 0.55;
      }
      for (const st of sites) {
        const built = world.built.includes(st.s.id);
        st.marker.visible = !built; st.hide.visible = built;
        st.roof.forEach((r, i) => (r.material = world.hidden ? roofSeeThrough : mat(i ? 0x5d7d36 : 0x4e6b2e)));
      }
      (player.material as THREE.MeshBasicMaterial).color.setHex(world.hidden ? 0x7fa0d8 : C.player);
      night.position.set(cam.position.x, cam.position.y, 0.95);
      night.scale.set(halfW * 2.2, halfH * 2.2, 1);
      (night.material as THREE.MeshBasicMaterial).opacity = ((1 - daylight(world)) / 0.75) * 0.55;
      renderer.render(scene, cam);
    },
  };
}

const PLAYER_R = 0.45;
