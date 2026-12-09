import * as THREE from 'three';
import type { World } from '../sim/world';

const VIEW_HEIGHT = 16; // world meters visible along the shorter screen side

/** Top-down orthographic view. Sim (x,y) maps to render (x,y); camera looks down -z. */
export function createView(world: World) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3f7a45);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.z = 10;

  const b = world.bounds;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(b.maxX - b.minX, b.maxY - b.minY), new THREE.MeshBasicMaterial({ color: 0x5c9e4f }));
  scene.add(ground);
  const grid = new THREE.GridHelper(30, 30, 0x4d8a42, 0x4d8a42);
  grid.rotation.x = Math.PI / 2; grid.position.z = 0.01;
  scene.add(grid);

  const disc = (r: number, color: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color }));
    m.position.z = z; scene.add(m); return m;
  };

  const player = disc(0.45, 0x2b6cd6, 0.3);
  const bushes = world.resources.map(r => { const m = disc(0.8, 0x2e6b2a, 0.1); m.position.set(r.pos.x, r.pos.y, 0.1); return { r, m, berries: disc(0.25, 0xc22b4a, 0.15) }; });
  bushes.forEach(({ r, berries }) => berries.position.set(r.pos.x, r.pos.y, 0.15));
  const creatures = world.creatures.map(c => ({ c, m: disc(0.3, 0xd8c8a8, 0.2), ring: new THREE.Mesh(new THREE.RingGeometry(0.38, 0.45, 24), new THREE.MeshBasicMaterial({ color: 0xffffff })) }));
  creatures.forEach(({ ring }) => { ring.position.z = 0.19; scene.add(ring); });
  const stateColor: Record<string, number> = { idle: 0xffffff, roam: 0x88ccff, alert: 0xffdd33, flee: 0xff3333, return: 0xaa88ff };

  function resize() {
    // Shorter screen side always shows VIEW_HEIGHT meters (portrait phones stay readable).
    const a = innerWidth / innerHeight;
    const w = a >= 1 ? VIEW_HEIGHT * a : VIEW_HEIGHT, h = a >= 1 ? VIEW_HEIGHT : VIEW_HEIGHT / a;
    cam.left = -w / 2; cam.right = w / 2; cam.top = h / 2; cam.bottom = -h / 2;
    cam.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', resize); resize();

  return {
    render(dt: number) {
      player.position.set(world.player.x, world.player.y, 0.3);
      // Smoothed follow camera.
      const k = 1 - Math.exp(-6 * dt);
      cam.position.x += (world.player.x - cam.position.x) * k;
      cam.position.y += (world.player.y - cam.position.y) * k;
      for (const { c, m, ring } of creatures) {
        m.position.set(c.pos.x, c.pos.y, 0.2);
        ring.position.set(c.pos.x, c.pos.y, 0.19);
        (ring.material as THREE.MeshBasicMaterial).color.setHex(stateColor[c.state]);
      }
      for (const { r, berries, m } of bushes) {
        berries.visible = r.amount > 0;
        (m.material as THREE.MeshBasicMaterial).color.setHex(r.amount > 0 ? 0x2e6b2a : 0x6b5a2a);
      }
      renderer.render(scene, cam);
    },
  };
}
