// 3D view for the web/iPhone build (mirror of Godot Scenes3D/Test3D.cs): same sim, toon look, orbit camera.
// Assets are lightweight copies in public/a3d (tools/sync-web-assets.mjs). Missing assets fall back to simple shapes.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { World } from '../sim/world';
import type { Creature } from '../sim/creature';
import type { Vec2 } from '../sim/types';
import { daylight, companionVisualGlow, lockSeconds } from '../sim/world';
import { fireLit, S } from '../sim/survival';
import { inShape } from '../sim/geometry';
import bfMonarch from '../../../../assets_export/sprites/butterfly_monarch_top.png';
import bfMorpho from '../../../../assets_export/sprites/butterfly_morpho_top.png';
import bfSwallowtail from '../../../../assets_export/sprites/butterfly_swallowtail_top.png';
import bfPeacock from '../../../../assets_export/sprites/butterfly_peacock_top.png';
import bfTiger from '../../../../assets_export/sprites/butterfly_tiger_top.png';

const A = `${import.meta.env.BASE_URL}a3d/`;
const BF = [bfMonarch, bfMorpho, bfSwallowtail, bfPeacock, bfTiger];
const W = (p: Vec2, y = 0) => new THREE.Vector3(p.x, y, -p.y);
const hash = (p: Vec2) => Math.abs(Math.floor(p.x * 73 + p.y * 151));
const LEN: Record<string, number> = { fox: 1.0, rabbit: 0.45, deer: 1.9, heron: 1.2, owl: 0.6, squirrel: 0.55, frog: 0.4 };
const CLIPS: Record<string, Record<string, string>> = {
  fox: { idle: 'canine_000001', walk: 'canine_000007', run: 'canine_000002', feed: 'canine_000017', rest: 'canine_000026', stalk: 'canine_000021' },
  deer: { idle: 'leanhooved_000014', walk: 'leanhooved_000013', run: 'leanhooved_000005', return: 'leanhooved_000010', alert: 'leanhooved_000007' },
  rabbit: { idle: 'rodentia_000008', walk: 'rodentia_000019', run: 'rodentia_000002', feed: 'rodentia_000004' },
  squirrel: { idle: 'rodentia_000008', walk: 'rodentia_000007', run: 'rodentia_000002', feed: 'rodentia_000004', alert: 'rodentia_000004' },
  frog: { idle: 'rodentia_000008', walk: 'rodentia_000019', run: 'rodentia_000002', alert: 'rodentia_000008' },
  heron: { idle: 'bird_000004', walk: 'bird_000006', run: 'bird_000006', stalk: 'bird_000006' },
  owl: { idle: 'bird_000004', walk: 'bird_000006', run: 'bird_000001', stalk: 'bird_000006' },
};
const clipKey = (s: string) => (['roam', 'seek_food', 'seek_water', 'seek_rest', 'investigate'].includes(s) ? 'walk' : ['flee', 'hunt_attempt'].includes(s) ? 'run' : ['feed', 'drink'].includes(s) ? 'feed' : s);
const TREE_VARIANTS = ['NormalTree_1', 'NormalTree_2', 'NormalTree_3', 'NormalTree_4', 'NormalTree_5', 'MapleTree_1', 'MapleTree_2', 'MapleTree_3', 'MapleTree_4', 'MapleTree_5'];

/** Camera yaw (rad) for camera-relative movement; 0 = looking north. */
export let camYaw = 0;
export function cameraRelative(m: Vec2): Vec2 {
  const s = Math.sin(camYaw), c = Math.cos(camYaw);
  return { x: c * m.x - s * m.y, y: s * m.x + c * m.y };
}

export function createView3D(world: World) {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // Adaptive resolution: start high (iPhone Pro: 3x screens), step down if frames run slow, back up when there's headroom.
  const maxDpr = Math.min(devicePixelRatio, mobile ? 2 : 2);
  let dpr = maxDpr, frameAvg = 16;
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  const hemi = new THREE.HemisphereLight(0xdde8ff, 0x4a6a3a, 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true; sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 120 });
  scene.add(sun, sun.target);

  // ---------- toon ----------
  const grad = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const toonify = (root: THREE.Object3D, castShadow = true) => root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = castShadow; m.receiveShadow = true;
    const conv = (src: THREE.Material) => {
      const s = src as THREE.MeshStandardMaterial;
      return new THREE.MeshToonMaterial({ map: s.map ?? null, color: s.color ?? new THREE.Color(0xffffff), gradientMap: grad, transparent: s.transparent, alphaTest: s.alphaTest, side: s.side });
    };
    m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
  });
  const tmat = (c: number) => new THREE.MeshToonMaterial({ color: c, gradientMap: grad });

  // ---------- loading ----------
  const loader = new GLTFLoader();
  const cache = new Map<string, Promise<GLTF | null>>();
  const load = (url: string) => { let p = cache.get(url); if (!p) cache.set(url, p = loader.loadAsync(A + url).catch(() => null)); return p; };
  /** Instance (optionally one named variant) normalized to height h, feet on ground, toon look. */
  async function model(url: string, h: number, variant?: string, skinned = false): Promise<{ obj: THREE.Object3D; gltf: GLTF } | null> {
    const g = await load(url); if (!g) return null;
    let src: THREE.Object3D = g.scene;
    if (variant) { const v = g.scene.getObjectByName(variant); if (!v) return null; src = v; }
    const inst = skinned ? skClone(src) : src.clone(true);
    if (variant) { inst.position.set(0, 0, 0); inst.updateMatrixWorld(true); }
    const box = new THREE.Box3().setFromObject(inst), size = box.getSize(new THREE.Vector3());
    const s = h / Math.max(size.y, 1e-4);
    const wrap = new THREE.Group(); inst.scale.multiplyScalar(s);
    const c = box.getCenter(new THREE.Vector3());
    inst.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    wrap.add(inst); toonify(wrap);
    return { obj: wrap, gltf: g };
  }
  const place = async (url: string, p: Vec2, h: number, variant?: string, yaw = hash(p) % 360) => {
    const m = await model(url, h, variant); if (!m) return null;
    m.obj.position.copy(W(p, variant?.startsWith('Bush') ? -h * 0.18 : variant?.includes('Flower') || variant?.startsWith('Grass') ? -h * 0.05 : 0)); m.obj.rotation.y = THREE.MathUtils.degToRad(yaw); scene.add(m.obj); return m.obj;
  };

  // ---------- terrain ----------
  const texLoader = new THREE.TextureLoader();
  const tex = (name: string, tile: number, w: number, h: number) => {
    const t = texLoader.load(`${A}tex/${name}.jpg`); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / tile, h / tile); return t;
  };
  const b = world.def.bounds, bw = b.maxX - b.minX, bh = b.maxY - b.minY, bc = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, p: Vec2, y: number, rot = 0) => {
    const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.copy(W(p, y)); m.receiveShadow = true; scene.add(m); return m;
  };
  flat(new THREE.PlaneGeometry(bw + 120, bh + 120), new THREE.MeshToonMaterial({ color: 0x5f9a45, gradientMap: grad }), bc, -0.02);
  flat(new THREE.PlaneGeometry(bw, bh), new THREE.MeshToonMaterial({ map: tex('leafy_grass', 5, bw, bh), color: new THREE.Color(0.62, 0.95, 0.45), gradientMap: grad }), bc, 0);
  const waterMats: THREE.ShaderMaterial[] = [];
  const waterTex = texLoader.load(`${A}tex/water.jpg`); waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
  for (const z of world.def.zones) {
    const s = z.shape;
    if (z.type === 'water' && s.kind === 'circle') {
      flat(new THREE.CircleGeometry(s.r! + 1.3, 64), new THREE.MeshToonMaterial({ map: tex('damp_beach_sand', 3, (s.r! + 1.3) * 2, (s.r! + 1.3) * 2), gradientMap: grad }), s, 0.006);
      const wm = new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, radius: { value: s.r }, daylight: { value: 1 }, center: { value: new THREE.Vector2(s.x, -s.y) }, tex: { value: waterTex } },
        vertexShader: 'varying vec3 wp; void main(){ vec4 p = modelMatrix * vec4(position,1.0); wp = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: WATER_FRAG,
      });
      waterMats.push(wm); flat(new THREE.CircleGeometry(s.r!, 64), wm, s, 0.014);
      continue;
    }
    const name = z.type === 'forest' ? 'forest_leaves_02' : z.type === 'path' ? 'rocky_trail' : z.type === 'degraded' ? 'brown_mud_leaves_01' : null;
    if (!name) continue;
    const y = z.type === 'forest' ? 0.004 : z.type === 'path' ? 0.012 : 0.02;
    if (s.kind === 'circle') flat(new THREE.CircleGeometry(s.r!, 48), new THREE.MeshToonMaterial({ map: tex(name, 4, s.r! * 2, s.r! * 2), gradientMap: grad }), s, y);
    else flat(new THREE.PlaneGeometry(s.w!, s.h!), new THREE.MeshToonMaterial({ map: tex(name, z.type === 'path' ? 3 : 4, s.w!, s.h!), gradientMap: grad }), s, y, s.rot ?? 0);
  }

  // ---------- static objects ----------
  const trees: { obj: THREE.Object3D; r: number; mats: THREE.Material[] }[] = [];
  const nObjects = world.def.objects.length; // runtime additions (restoration flowers) are props
  world.def.objects.forEach(o => {
    const p = { x: o.x, y: o.y }, h = hash(p);
    if (o.type === 'tree' || o.type === 'landmark_oak') {
      const v = o.type === 'tree' ? TREE_VARIANTS[h % TREE_VARIANTS.length] : 'MapleTree_1';
      place(v.startsWith('Maple') ? 'nature/Maple_Trees.glb' : 'nature/Trees.glb', p, o.type === 'tree' ? 4.5 + o.r * 1.5 : 8, v).then(t => {
        if (!t) return;
        const mats: THREE.Material[] = [];
        t.traverse(m => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.material = (mm.material as THREE.Material).clone(); mats.push(mm.material as THREE.Material); } });
        trees.push({ obj: t, r: o.type === 'tree' ? 2.6 : 4, mats });
      });
    }
    else if (o.type === 'bush') place('nature/Bushes.glb', p, o.r * 1.4, h % 3 === 0 ? 'Bush_Flowers' : 'Bush');
    else if (o.type === 'rock') place('nature/Rocks.glb', p, o.r * 1.2, `Rock_${h % 5 + 1}`);
    else if (o.type === 'flowers') place('nature/Flowers.glb', p, 0.5, `Flower_${h % 5 + 1}_Clump`);
    else if (o.type === 'log') place('kenney/tree-log.glb', p, 0.6);
    else if (o.type === 'chest') place('models/chest.glb', p, 0.8);
  });
  // Grass, reeds, undergrowth (deterministic).
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0, n = 0; i < 1500 && n < (mobile ? 90 : 180); i++) {
    const p = { x: b.minX + rnd() * bw, y: b.minY + rnd() * bh };
    if (world.env.blocked(p, 0.6) || world.def.zones.some(z => ['water', 'path', 'degraded'].includes(z.type) && inShape(p, z.shape, 0.5))) continue;
    place('nature/Grass.glb', p, 0.35 + rnd() * 0.25, hash(p) % 3 === 0 ? 'Grass_Large_Extruded' : 'Grass_Small'); n++;
  }
  for (const z of world.def.zones.filter(z => z.type === 'water' && z.shape.kind === 'circle')) for (let i = 0; i < 20; i++) {
    const a = rnd() * Math.PI * 2, d = z.shape.r! + 0.3 + rnd() * 0.9;
    place(i % 3 ? 'plants/reed_b.glb' : 'plants/reed_a.glb', { x: z.shape.x + Math.cos(a) * d, y: z.shape.y + Math.sin(a) * d }, 0.6 + rnd() * 0.5);
  }
  for (let i = 0, n = 0; i < 1500 && n < (mobile ? 35 : 60); i++) {
    const p = { x: b.minX + rnd() * bw, y: b.minY + rnd() * bh };
    if (world.env.zoneAt(p)?.type !== 'forest' || world.env.blocked(p, 0.5)) continue;
    place(`plants/plant_${'abcd'[n % 4]}.glb`, p, 0.5 + rnd() * 0.5); n++;
  }
  // Archery target (camp).
  const tgp = world.def.camp?.target;
  if (tgp) {
    const g = new THREE.Group(); g.position.copy(W({ x: tgp[0], y: tgp[1] })); g.rotation.y = Math.PI / 2; scene.add(g);
    [0xf2efe6, 0xd8341e, 0xf2efe6, 0xd8341e, 0xf2d64b].forEach((c, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5 - i * 0.1, 0.5 - i * 0.1, 0.06 + i * 0.01, 24), tmat(c)); m.rotation.x = Math.PI / 2; m.position.y = 1; g.add(m); });
    for (const dx of [-0.35, 0.35]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 8), tmat(0x7a5a30)); p.position.set(dx, 0.55, 0.05); g.add(p); }
  }
  // Camp (workbench, anvil, tools) — positions from world data.
  const wb = world.def.camp?.workbench;
  if (wb) {
    const c = { x: wb[0], y: wb[1] }, at = (dx: number, dy: number) => ({ x: c.x + dx, y: c.y + dy });
    for (const [f, dx, dy, h, yaw] of [['workbench', 0, 0, 1.0, 0], ['workbench-anvil', 2.4, 0.2, 0.9, -10], ['workbench-grind', -2.2, 0.3, 1.0, 15], ['tent-canvas', -1.5, 3.2, 2.2, 200],
      ['bedroll', 1.6, 3.0, 0.25, 80], ['tool-axe', -0.4, -0.9, 0.75, 20], ['tool-pickaxe', 0.3, -1.0, 0.8, -15], ['tool-shovel', 0.9, -0.9, 1.0, 5], ['tool-hammer', 2.6, -0.8, 0.45, 40],
      ['tool-hoe', -1.0, -1.0, 1.0, -25], ['resource-wood', 3.4, 1.8, 0.5, 30], ['resource-stone', -3.2, 1.6, 0.4, 0], ['barrel', 3.6, -0.5, 0.9, 0]] as const)
      place(`kenney/${f}.glb`, at(dx, dy), h, undefined, yaw);
  }

  // ---------- creatures ----------
  type View = { obj: THREE.Object3D; mixer?: THREE.AnimationMixer; acts: Map<string, THREE.AnimationAction>; cur?: string; last: Vec2; yaw: number; bf?: THREE.Mesh };
  const views = new Map<Creature, View>();
  let bfN = 0;
  function spawn(c: Creature) {
    const v: View = { obj: new THREE.Group(), acts: new Map(), last: { ...c.pos }, yaw: 0 };
    views.set(c, v); scene.add(v.obj); v.obj.position.copy(W(c.pos));
    if (c.species.movement.flies) {
      const t = texLoader.load(BF[bfN++ % BF.length]); t.colorSpace = THREE.SRGBColorSpace;
      v.bf = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
      v.bf.rotation.x = -Math.PI / 2; v.obj.add(v.bf); return;
    }
    const len = LEN[c.species.id] ?? 0.6;
    model(`models/${c.species.id}.glb`, 1, undefined, true).then(m => {
      if (!m || !views.has(c)) return;
      // Normalize by body length rather than height (same as PC).
      const sz = new THREE.Box3().setFromObject(m.obj).getSize(new THREE.Vector3());
      m.obj.scale.setScalar(len / Math.max(sz.x, sz.z, 1e-4));
      m.obj.position.y -= ({ heron: 0.07, owl: 0.03 } as Record<string, number>)[c.species.id] ?? 0;
      v.obj.add(m.obj);
      v.mixer = new THREE.AnimationMixer(m.obj);
      for (const a of m.gltf.animations) v.acts.set(a.name, v.mixer.clipAction(a));
    });
  }
  world.creatures.forEach(spawn);

  // Player + companion.
  const player = new THREE.Group(); scene.add(player);
  let pMixer: THREE.AnimationMixer | undefined; const pActs = new Map<string, THREE.AnimationAction>(); let pCur = '';
  const held = new Map<string, THREE.Object3D>();
  let torchHand: THREE.Object3D | null = null, flameMat: THREE.ShaderMaterial | null = null;
  let torch: THREE.Object3D | null = null, torchLight: THREE.PointLight | null = null, flame: THREE.Mesh | null = null;
  model('models/player.glb', 1.6, undefined, true).then(async m => {
    if (!m) return; player.add(m.obj); pMixer = new THREE.AnimationMixer(m.obj); for (const a of m.gltf.animations) pActs.set(a.name, pMixer.clipAction(a));
    // Hand torch (CC0 Fantasy Torch Pack) on the right hand bone; flame + light flicker when lit.
    const hand = m.obj.getObjectByName('RightHand');
    if (!hand) return;
    torchHand = hand;
    // Torch: Rodin model of the user's torch + procedural cartoon flame (same shader idea as PC) + flickering light.
    const tm = await model('props/torch.glb', 0.7); if (!tm) return;
    flameMat = new THREE.ShaderMaterial({ uniforms: { time: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: FLAME_FRAG, side: THREE.DoubleSide });
    flame = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.5), flameMat); flame.position.y = 0.87;
    torchLight = new THREE.PointLight(0xffb060, 2.5, 9); torchLight.position.y = 0.85;
    tm.obj.add(flame, torchLight);
    // Grip on the hand bone (same as PC): follows every hand movement; flipped so +Y points up out of the fist; undo model scale.
    m.obj.updateMatrixWorld(true);
    const grip = new THREE.Group(); hand.add(grip);
    grip.scale.setScalar(1 / Math.max(hand.getWorldScale(new THREE.Vector3()).x, 1e-4)); grip.rotation.x = Math.PI;
    grip.add(tm.obj); tm.obj.position.set(0, -0.7 * 0.45, 0.03); torch = tm.obj;
    const heldAdd = (name: string, o: THREE.Object3D | null, gripAt: number) => { if (!o) return; o.position.set(0, -gripAt, 0); o.visible = false; grip.add(o); held.set(name, o); };
    for (const [n, f, h, g] of [['axe', 'tool-axe', 0.7, 0.18], ['pickaxe', 'tool-pickaxe', 0.75, 0.19], ['shovel', 'tool-shovel', 1.0, 0.6]] as const)
      model(`kenney/${f}.glb`, h).then(r => heldAdd(n, r?.obj ?? null, g));
    const stick = (len: number, r: number, c: number) => { const g2 = new THREE.Group(); const c1 = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r, len, 6), tmat(c)); c1.position.y = len / 2; g2.add(c1); return g2; };
    const rod = stick(2.4, 0.025, 0x9a7a4a); heldAdd('rod', rod, 0.36);
    const spear = stick(1.8, 0.025, 0x8a6a3c); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), tmat(0x6e6a64)); tip.position.y = 1.9; spear.add(tip); heldAdd('spear', spear, 0.8);
    model('props/bow.glb', 1.2).then(r => { if (r) { r.obj.rotation.y = Math.PI / 2; heldAdd('bow', r.obj, 0.6); } });
  });
  const crythyn = new THREE.Group(); scene.add(crythyn);
  let cMixer: THREE.AnimationMixer | undefined; const cActs = new Map<string, THREE.AnimationAction>(); let cCur = '';
  model('models/crythyn.glb', 0.75, undefined, true).then(m => { if (!m) return; crythyn.add(m.obj); cMixer = new THREE.AnimationMixer(m.obj); for (const a of m.gltf.animations) cActs.set(a.name, cMixer.clipAction(a)); });
  const crLight = new THREE.PointLight(0x66d9ff, 0, 4); scene.add(crLight);
  const play = (acts: Map<string, THREE.AnimationAction>, cur: string, next: string, speed = 1) => {
    const a = acts.get(next); if (!a) return cur;
    a.timeScale = speed;
    if (next !== cur) { acts.get(cur)?.fadeOut(0.25); a.reset().fadeIn(0.25).play(); }
    return next;
  };

  // ---------- dynamic props ----------
  const props = new THREE.Group(); scene.add(props);
  let propSig = ''; const fireLights: THREE.PointLight[] = [];
  const gs = Math.max(25, ...world.def.zones.map(z => z.restoration?.growSeconds ?? 0));
  function updateProps() {
    const sig = world.resources.map(r => r.amount).join() + '|' + Object.values(world.plantings).flat().map(p => Math.min(4, Math.floor((world.time - p.t) / gs * 4))).join()
      + '|' + world.built.join() + '|' + world.def.objects.length + '|' + world.campfires.map(f => fireLit(world, f)).join();
    if (sig === propSig) return; propSig = sig;
    props.clear(); fireLights.length = 0;
    const ball = (r: number, c: number, p: Vec2, y: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), tmat(c)); m.position.copy(W(p, y)); m.castShadow = true; props.add(m); };
    for (const r of world.resources) {
      if (r.amount <= 0) continue;
      const col = r.kind === 'berries' ? 0xc22b4a : r.kind === 'seeds' ? 0xd9b440 : r.kind === 'stone' ? 0x9a9a94 : 0xa0784a;
      if (r.kind === 'berries') model('nature/Bushes.glb', 1.0, 'Bush').then(m => { if (m && propSig === sig) { m.obj.position.copy(W(r.pos, -0.18)); props.add(m.obj); } });
      for (let i = 0; i < r.amount; i++) {
        const o = { x: r.pos.x + Math.cos(i * 2.1) * 0.35, y: r.pos.y + Math.sin(i * 2.1) * 0.35 };
        if (r.kind === 'sticks') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), tmat(col)); m.position.copy(W(o, 0.05)); m.rotation.set(Math.PI / 2, 0, i * 0.8); props.add(m); }
        else ball(r.kind === 'stone' ? 0.16 : 0.12, col, o, r.kind === 'berries' ? 0.55 : 0.1);
      }
    }
    for (const p of Object.values(world.plantings).flat()) {
      const g = Math.min(1, Math.max(0.15, (world.time - p.t) / gs));
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.6 * g, 6), tmat(0x4c9a3a)); st.position.copy(W(p, 0.3 * g)); props.add(st);
      ball(0.18 * g, g >= 1 ? 0xf2e15b : 0x6fbf4a, p, 0.6 * g);
    }
    for (const s of world.def.buildSites)
      if (world.built.includes(s.id)) model('models/hut_1.glb', 2.6).then(m => { if (m && propSig === sig) { m.obj.position.copy(W(s)); props.add(m.obj); } });
      else { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), tmat(0x7a5a30)); m.position.copy(W(s, 0.35)); props.add(m); }
    for (let i = nObjects; i < world.def.objects.length; i++) {
      const o = world.def.objects[i];
      model('nature/Flowers.glb', 0.5, `Flower_${i % 5 + 1}_Clump`).then(m => { if (m && propSig === sig) { m.obj.position.copy(W(o)); props.add(m.obj); } });
    }
    for (const f of world.campfires) {
      model('kenney/campfire-pit.glb', 0.45).then(m => { if (m && propSig === sig) { m.obj.position.copy(W(f)); props.add(m.obj); } });
      if (!fireLit(world, f)) continue;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 8), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85 }));
      fl.position.copy(W(f, 0.5)); props.add(fl);
      const l = new THREE.PointLight(0xff9a40, 3, S.fireRange + 2); l.position.copy(W(f, 1)); props.add(l); fireLights.push(l);
    }
  }

  // ---------- camera ----------
  let pitch = 0.59, distCam = 10.8;
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('pointermove', e => { if (e.buttons & 2) { camYaw -= e.movementX * 0.006; pitch = Math.min(1.3, Math.max(0.2, pitch + e.movementY * 0.004)); } });
  addEventListener('wheel', e => { distCam = Math.min(24, Math.max(4, distCam * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: true });
  // Phone: two-finger drag turns the camera, pinch zooms.
  let t2: { x: number; d: number } | null = null;
  addEventListener('touchmove', e => {
    if (e.touches.length !== 2) { t2 = null; return; }
    const [a, c] = [e.touches[0], e.touches[1]], x = (a.clientX + c.clientX) / 2, d = Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY);
    if (t2) { camYaw -= (x - t2.x) * 0.008; distCam = Math.min(24, Math.max(4, distCam * t2.d / d)); }
    t2 = { x, d };
  }, { passive: true });
  addEventListener('touchend', () => { t2 = null; });

  let lastW = 0, lastH = 0, clock = 0;
  const resize = () => { lastW = innerWidth; lastH = innerHeight; renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 75 : 55; cam.updateProjectionMatrix(); };
  const face = (o: THREE.Object3D, dx: number, dy: number, cur: number) => {
    if (Math.hypot(dx, dy) < 1e-3) return cur;
    const target = Math.atan2(dx, -dy);
    let d = target - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    o.rotation.y = cur + d * 0.2; return o.rotation.y;
  };
  let stillT = 0, pBaseY: number | undefined;
  // Visible arrow: released ~0.45 s into the shot, arcs to the target (bullseye / ring / miss), sticks for 6 s.
  let arrowShotAt = -1, arrow: THREE.Group | null = null, aFrom = new THREE.Vector3(), aTo = new THREE.Vector3(), aLand = 0;
  function updateArrow() {
    const tg = world.def.camp?.target;
    if (world.animCue === 'shoot' && world.animCueAt !== arrowShotAt && world.time - world.animCueAt >= 0.45 && tg) {
      arrowShotAt = world.animCueAt; if (arrow) scene.remove(arrow);
      arrow = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6), tmat(0xc9a46a)); shaft.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 6), tmat(0x6e6a64)); tip.rotation.x = Math.PI / 2; tip.position.z = 0.38;
      const fl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.005, 0.1), tmat(0xd8341e)); fl.position.z = -0.3;
      arrow.add(shaft, tip, fl); scene.add(arrow);
      const r = world.shotResult, s1 = Math.sin(world.animCueAt * 97), s2 = Math.cos(world.animCueAt * 53);
      const off = r === 0 ? [0, 0, 0] : r === 1 ? [s1 * 0.25, s2 * 0.25, 0] : [s1 < 0 ? -0.9 : 0.9, -0.6, 0.4];
      aFrom = W(world.player, 1.3); aTo = W({ x: tg[0], y: tg[1] }, 1.0 + off[1]).add(new THREE.Vector3(off[2], 0, off[0]));
      aLand = world.time + 0.35;
    }
    if (!arrow) return;
    const k = Math.min(1, Math.max(0, 1 - (aLand - world.time) / 0.35));
    const p = aFrom.clone().lerp(aTo, k); p.y += Math.sin(k * Math.PI) * 0.4;
    if (k < 1) { arrow.position.copy(p); arrow.lookAt(p.clone().add(aTo.clone().sub(aFrom))); }
    if (world.time - aLand > 6) { scene.remove(arrow); arrow = null; }
  }
  let pYaw = 0, cYaw = 0, crLast = { ...world.companionPos };
  const camTarget = W(world.player, 0.5);

  return {
    cam, scene,
    setDebug(_on: boolean) { /* debug overlay is text-only in 3D */ },
    render(dt: number, _nearId: string | null) {
      if (innerWidth !== lastW || innerHeight !== lastH) resize();
      clock += dt;
      frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
      if (clock > 3 && ((frameAvg > 20 && dpr > 1) || (frameAvg < 13 && dpr < maxDpr))) {
        dpr = Math.min(maxDpr, Math.max(1, dpr + (frameAvg > 20 ? -0.25 : 0.25))); renderer.setPixelRatio(dpr); resize(); frameAvg = 16;
      }
      const day = daylight(world);
      // Sky, sun, ambient by time of day.
      const sky = new THREE.Color(0x0f1a33).lerp(new THREE.Color(0x8fb8de), (day - 0.25) / 0.75);
      scene.background = sky; renderer.setClearColor(sky);
      sun.intensity = 0.3 + 2.2 * (day - 0.25) / 0.75; hemi.intensity = 0.35 + 0.8 * (day - 0.25) / 0.75;
      const pp = W(world.player);
      sun.position.copy(pp).add(new THREE.Vector3(12, 25, 8)); sun.target.position.copy(pp);
      for (const wm of waterMats) { wm.uniforms.time.value = clock; wm.uniforms.daylight.value = day; }
      // Player.
      const sm = 1 - Math.exp(-22 * dt);
      if (player.position.distanceTo(pp) > 3) player.position.copy(pp); else player.position.lerp(pp, sm);
      const sp = Math.hypot(world.playerVel.x, world.playerVel.y);
      if (sp > 0.2) pYaw = face(player, world.playerVel.x, world.playerVel.y, pYaw);
      const idle = sp < (pCur === 'human_000093' ? 0.6 : 0.25);
      stillT = idle ? stillT + dt : 0;
      let clip = idle ? (stillT > 6 ? 'human_000025' : 'human_000093') : world.hidden ? 'human_000073' : sp > 5.2 ? 'human_000067' : sp > 3.2 ? 'human_000049' : 'human_000089';
      let rate = idle || sp > 5.2 ? 1 : Math.max(0.6, sp / 2.2);
      const since = world.time - world.animCueAt;
      if (world.animCue === 'fish' && since < 3.4) { clip = 'human_000016'; rate = 2.6; }
      if (['chop', 'mine'].includes(world.animCue ?? '') && since < 1.4) { clip = 'mx_chop'; rate = 1.7; }
      if (world.animCue === 'dig' && since < 2.5) { clip = 'mx_dig'; rate = 2; }
      if (world.animCue === 'plant' && since < 2.8) { clip = 'mx_plant'; rate = 2; }
      if (world.animCue === 'shoot' && since < 1.6) {
        clip = 'human_000064'; rate = 1.4;
        const tg = world.def.camp?.target; if (tg) { pYaw = Math.atan2(tg[0] - world.player.x, -(tg[1] - world.player.y)); player.rotation.y = pYaw; }
      }
      pCur = play(pActs, pCur, clip, rate);
      { const pm = player.children[0]; if (pm) { pBaseY ??= pm.position.y; pm.position.y += (pBaseY + (clip === 'mx_plant' ? -0.42 : 0) - pm.position.y) * 0.25; } }
      pMixer?.update(dt);
      if (torch) {
        const cue = world.animCue, since2 = world.time - world.animCueAt;
        const tool = cue === 'chop' ? 'axe' : cue === 'mine' ? 'pickaxe' : cue === 'dig' ? 'shovel' : cue === 'shoot' ? 'bow' : cue === 'fish' ? ('rod' in world.tools ? 'rod' : 'spear') : null;
        const showing = !!tool && since2 < lockSeconds(cue) + 0.2;
        for (const [k, o] of held) o.visible = showing && k === tool;
        torch.visible = world.torchOn && !showing;
        if (torchLight && flame) { torchLight.intensity = 2.3 + 0.6 * Math.sin(clock * 17) * Math.sin(clock * 11); if (flameMat) flameMat.uniforms.time.value = clock; flame.rotation.y = camYaw - player.rotation.y; }
      }
      // Companion.
      const cp = world.companionPos, cmv = Math.hypot(cp.x - crLast.x, cp.y - crLast.y);
      { const ct = W(cp); if (crythyn.position.distanceTo(ct) > 3) crythyn.position.copy(ct); else crythyn.position.lerp(ct, sm); } cYaw = face(crythyn, cp.x - crLast.x, cp.y - crLast.y, cYaw);
      const cs = cmv / Math.max(dt, 1e-3); crLast = { ...cp };
      cCur = play(cActs, cCur, cs > 3.5 ? 'canine_000002' : cs > 0.2 ? 'canine_000007' : 'canine_000001');
      cMixer?.update(dt);
      const g = companionVisualGlow(world);
      crLight.position.copy(W(cp, 0.6)); crLight.intensity = g * (2 + Math.sin(clock * 4));
      // Creatures (population changes add/remove views).
      for (const c of world.creatures) if (!views.has(c)) spawn(c);
      for (const [c, v] of views) if (!world.creatures.includes(c)) { scene.remove(v.obj); views.delete(c); }
      for (const [c, v] of views) {
        const mx = c.pos.x - v.last.x, my = c.pos.y - v.last.y;
        { const ct = W(c.pos, v.bf ? 0.6 + Math.sin(clock * 3 + c.pos.x) * 0.15 : 0); if (v.obj.position.distanceTo(ct) > 3) v.obj.position.copy(ct); else v.obj.position.lerp(ct, sm); }
        if (Math.hypot(mx, my) > 1e-3) v.yaw = face(v.obj, mx, my, v.yaw);
        v.last = { ...c.pos };
        if (v.bf) { v.bf.scale.x = 0.25 + 0.75 * Math.abs(Math.sin(clock * 14 + c.id.length)); continue; }
        const map = CLIPS[c.species.id];
        if (map && v.mixer) { v.cur = play(v.acts, v.cur ?? '', map[clipKey(c.state)] ?? map.idle); v.mixer.update(dt); }
      }
      updateProps();
      updateArrow();
      for (const l of fireLights) l.intensity = 2.4 + 0.8 * Math.sin(clock * 13) * Math.sin(clock * 7);
      // Camera orbit + fade trees between camera and player.
      const horiz = distCam * Math.cos(pitch);
      // Smoothed follow camera (removes jitter from the fixed-step sim).
      camTarget.lerp(player.position.clone().setY(0.5), 1 - Math.exp(-10 * dt));
      cam.position.copy(camTarget).add(new THREE.Vector3(Math.sin(camYaw) * horiz, distCam * Math.sin(pitch) - 0.5, Math.cos(camYaw) * horiz));
      cam.lookAt(camTarget);
      const c2 = new THREE.Vector2(cam.position.x, cam.position.z), p2 = new THREE.Vector2(pp.x, pp.z), seg = p2.clone().sub(c2), l2 = Math.max(seg.lengthSq(), 1e-4);
      for (const t of trees) {
        const q = new THREE.Vector2(t.obj.position.x, t.obj.position.z), k = Math.min(1, Math.max(0, q.clone().sub(c2).dot(seg) / l2));
        const block = k < 0.97 && c2.clone().addScaledVector(seg, k).distanceTo(q) < t.r && q.distanceTo(p2) > 0.8;
        for (const m of t.mats) { m.transparent = true; m.opacity += ((block ? 0.25 : 1) - m.opacity) * 0.15; m.depthWrite = m.opacity > 0.95; }
      }
      renderer.render(scene, cam);
    },
  };
}

const WATER_FRAG = `
uniform float time; uniform float radius; uniform float daylight; uniform vec2 center; uniform sampler2D tex;
varying vec3 wp;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  float r = length(wp.xz - center) / max(radius, 0.01);
  float t = time * 0.25; vec2 p = wp.xz * 0.6;
  float n = noise(p + vec2(t, t*0.6)) * 0.6 + noise(p*2.3 - vec2(t*1.3, -t)) * 0.4;
  float depth = floor((1.0 - r) * 2.5 + n * 0.6 + 0.6) / 2.5;
  vec3 deep = vec3(0.02, 0.17, 0.42), shallow = vec3(0.05, 0.33, 0.60), foam = vec3(0.92, 0.98, 1.0);
  vec3 col = mix(shallow, deep, clamp(depth, 0.0, 1.0));
  vec3 tx = (texture2D(tex, wp.xz*0.12 + vec2(t*0.15, t*0.08)).rgb + texture2D(tex, wp.xz*0.09 - vec2(t*0.1, -t*0.12)).rgb) * 0.5;
  col *= mix(0.75, 1.35, floor(dot(tx, vec3(0.3,0.5,0.2)) * 4.0) / 4.0);
  float d = 0.5 - abs(fract(n * 4.0) - 0.5);
  col = mix(col, foam, (1.0 - smoothstep(0.0, 0.035, d)) * 0.35);
  float sp = step(0.985, noise(wp.xz*9.0 + vec2(t*3.0, 0.0))) * (0.5 + 0.5*sin(time*6.0 + wp.x*3.0));
  col = mix(col, foam, sp * 0.8 * daylight);
  col = mix(col, foam, smoothstep(0.92 + n*0.04, 0.985, r) * 0.85);
  gl_FragColor = vec4(col * mix(0.45, 1.0, daylight), 1.0);
  #include <colorspace_fragment>
}`;

const FLAME_FRAG = `
uniform float time; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 uv = vec2(vUv.x * 2.0 - 1.0, vUv.y); float t = time;
  float n = noise(vec2(uv.x*3.0, uv.y*4.0 - t*3.0)) * 2.0 - 1.0, n2 = noise(vec2(uv.x*7.0 + 3.0, uv.y*6.0 - t*5.0)) * 2.0 - 1.0;
  float x = uv.x + n*0.18*uv.y + n2*0.06*uv.y;
  float width = mix(0.62, 0.0, pow(clamp(uv.y, 0.0, 1.0), 0.75)) * (0.9 + 0.1*sin(t*9.0));
  float body = width - abs(x) - max(0.0, 0.12 - uv.y) * 2.5;
  float a = step(0.0, body), b2 = step(0.0, body - 0.12 - n2*0.03), b3 = step(0.0, body - 0.26 - n*0.03) * step(uv.y, 0.7);
  vec2 sp = vec2(uv.x*5.0, uv.y*5.0 - t*2.5);
  float spark = step(0.94, hash(floor(sp))) * step(length(fract(sp) - 0.5), 0.12) * step(0.55, uv.y);
  if (max(a, spark) < 0.5) discard;
  vec3 col = mix(vec3(0.86,0.16,0.05), vec3(1.0,0.48,0.05), b2); col = mix(col, vec3(1.0,0.88,0.32), b3); col = mix(col, vec3(1.0,0.88,0.32), spark*(1.0-a));
  gl_FragColor = vec4(col, 1.0);
}`;
