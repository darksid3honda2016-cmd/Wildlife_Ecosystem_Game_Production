/** Browser storage adapter. All access guarded: private mode / blocked storage must not break the game. */
const SAVE_KEY = 'wildlife.stage1.save';
const SEEN_HELP_KEY = 'wildlife.stage1.seenHelp';

function get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function set(key: string, v: string): boolean { try { localStorage.setItem(key, v); return true; } catch { return false; } }
function del(key: string) { try { localStorage.removeItem(key); } catch { /* ignore */ } }

export const storage = {
  readSave(): { raw: unknown } | { error: string } | null {
    const s = get(SAVE_KEY);
    if (s === null) return null;
    try { return { raw: JSON.parse(s) }; } catch (e) { return { error: `corrupted save (${(e as Error).message})` }; }
  },
  writeSave(data: unknown): boolean { return set(SAVE_KEY, JSON.stringify(data)); },
  clearSave() { del(SAVE_KEY); },
  /** Keep a copy of an unreadable save so a tester can still report it. */
  quarantine() { const s = get(SAVE_KEY); if (s !== null) set(`${SAVE_KEY}.bad.${Date.now()}`, s); del(SAVE_KEY); },
  seenHelp: () => get(SEEN_HELP_KEY) === '1',
  markHelpSeen: () => { set(SEEN_HELP_KEY, '1'); },
};
