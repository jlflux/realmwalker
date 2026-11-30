import type { SaveState } from './types.ts';
import { Game } from './game.ts';

const KEY = 'realmwalker-save-v1';

export function loadSave(): SaveState | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    const s = JSON.parse(raw) as SaveState;
    if (!s || (s.version as number) > 2 || typeof s.level !== 'number') return undefined;
    s.speed ??= 1;
    return Game.migrate(s);
  } catch {
    return undefined;
  }
}

export function writeSave(json: string) {
  try {
    localStorage.setItem(KEY, json);
  } catch {
    /* storage full or blocked — non-fatal */
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
