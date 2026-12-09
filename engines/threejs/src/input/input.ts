import type { Vec2 } from '../sim/types';

/** Action-level input: gameplay never reads raw keys/touches. */
export interface Input { move(): Vec2; consumeInteract(): boolean }

export function createInput(actBtn: HTMLElement, stick: HTMLElement, knob: HTMLElement): Input {
  const keys = new Set<string>();
  let interact = false;
  const touchMove: Vec2 = { x: 0, y: 0 };
  let stickId: number | null = null, ox = 0, oy = 0;
  const R = 55;

  addEventListener('keydown', e => {
    keys.add(e.code);
    if (e.code === 'KeyE' || e.code === 'Space') interact = true;
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  actBtn.addEventListener('pointerdown', e => { e.stopPropagation(); interact = true; });

  // Floating virtual joystick: any pointer down outside the button.
  addEventListener('pointerdown', e => {
    if (stickId !== null || e.target === actBtn) return;
    stickId = e.pointerId; ox = e.clientX; oy = e.clientY;
    stick.style.display = 'block';
    stick.style.left = `${ox - R}px`; stick.style.top = `${oy - R}px`;
    knob.style.transform = '';
  });
  addEventListener('pointermove', e => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    touchMove.x = dx / R; touchMove.y = -dy / R; // screen-down = world -y
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null; touchMove.x = touchMove.y = 0; stick.style.display = 'none';
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);

  return {
    move() {
      const k = (c: string) => (keys.has(c) ? 1 : 0);
      const kx = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft');
      const ky = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown');
      return kx || ky ? { x: kx, y: ky } : { ...touchMove };
    },
    consumeInteract() { const v = interact; interact = false; return v; },
  };
}
