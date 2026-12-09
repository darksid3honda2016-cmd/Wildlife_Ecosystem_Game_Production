// Crythyn story beats: short lines triggered by sim events (once per session each), plus nightfall.
const ONCE: [(e: string) => boolean, string][] = [
  [e => e.startsWith('Discovered'), 'Crythyn: Every creature here has a story. Let\u2019s find them all.'],
  [e => e.includes('was born'), 'Crythyn: New life! The land is healing.'],
  [e => e.includes('left to find food'), 'Crythyn: Too little food\u2026 planting more would help them.'],
  [e => e.includes('restored'), 'Crythyn: Can you feel it? The ground remembers how to grow.'],
  [e => e.includes('built'), 'Crythyn: A quiet place to watch. Be still, and they will come.'],
  [e => e.startsWith('All objectives'), 'Crythyn: You have done so much. But there is always more to watch.'],
];
export const NIGHT_LINE = 'Crythyn: The night creatures are waking. Stay close to me.';
export function createStory() {
  const said = new Set<number>();
  let wasDay = true;
  return {
    lines(ev: string[]): string[] {
      const out: string[] = [];
      for (const e of ev) ONCE.forEach(([f, l], i) => { if (!said.has(i) && f(e)) { said.add(i); out.push(l); } });
      return out;
    },
    night(daylight: number): string | null {
      const day = daylight >= 0.4, fell = wasDay && !day; wasDay = day;
      return fell ? NIGHT_LINE : null;
    },
  };
}
