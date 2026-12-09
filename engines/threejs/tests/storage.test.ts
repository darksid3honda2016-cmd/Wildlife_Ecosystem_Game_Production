import { describe, it, expect, beforeEach, vi } from 'vitest';

/** In-memory localStorage stand-in (optionally throwing, like Safari private mode). */
function fakeStorage(throwing = false) {
  const m = new Map<string, string>();
  const guard = () => { if (throwing) throw new Error('SecurityError'); };
  return {
    getItem: (k: string) => (guard(), m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { guard(); m.set(k, v); },
    removeItem: (k: string) => { guard(); m.delete(k); },
    keys: () => [...m.keys()],
  };
}

describe('browser storage adapter', () => {
  beforeEach(() => { vi.resetModules(); });

  it('reports a corrupted save and quarantines it', async () => {
    const ls = fakeStorage(); vi.stubGlobal('localStorage', ls);
    const { storage } = await import('../src/ui/storage');
    ls.setItem('wildlife.stage1.save', '{broken json');
    const r = storage.readSave();
    expect(r && 'error' in r).toBe(true);
    storage.quarantine();
    expect(storage.readSave()).toBe(null);
    expect(ls.keys().some(k => k.startsWith('wildlife.stage1.save.bad.'))).toBe(true);
  });

  it('round-trips a save', async () => {
    vi.stubGlobal('localStorage', fakeStorage());
    const { storage } = await import('../src/ui/storage');
    expect(storage.writeSave({ a: 1 })).toBe(true);
    expect(storage.readSave()).toEqual({ raw: { a: 1 } });
  });

  it('never throws when storage is blocked', async () => {
    vi.stubGlobal('localStorage', fakeStorage(true));
    const { storage } = await import('../src/ui/storage');
    expect(storage.readSave()).toBe(null);
    expect(storage.writeSave({ a: 1 })).toBe(false);
    expect(() => { storage.clearSave(); storage.quarantine(); storage.markHelpSeen(); }).not.toThrow();
    expect(storage.seenHelp()).toBe(false);
  });
});
