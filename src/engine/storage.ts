import { COUNTRY_META_MAP } from './data';
import { getCountryCities } from './init';
import type { GameState, SaveSlotMeta } from './types';

const SLOT_PREFIX = 'zhanguoce_save_slot_';
const AUTOSAVE_KEY = 'zhanguoce_autosave';

export function saveToSlot(slot: number, state: GameState): void {
  const cleanState: GameState = { ...state, battle: null };
  const payload = {
    savedAt: new Date().toISOString(),
    state: cleanState,
  };
  localStorage.setItem(`${SLOT_PREFIX}${slot}`, JSON.stringify(payload));
}

export function loadFromSlot(slot: number): GameState | null {
  try {
    const raw = localStorage.getItem(`${SLOT_PREFIX}${slot}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.state ?? null;
  } catch {
    return null;
  }
}

export function saveAutosave(state: GameState): void {
  try {
    const cleanState: GameState = { ...state, battle: null };
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), state: cleanState }));
  } catch {
    // ignore quota errors
  }
}

export function loadAutosave(): GameState | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw)?.state ?? null;
  } catch {
    return null;
  }
}

export function listSaveSlots(): SaveSlotMeta[] {
  const slots: SaveSlotMeta[] = [];
  for (let i = 1; i <= 10; i++) {
    try {
      const raw = localStorage.getItem(`${SLOT_PREFIX}${i}`);
      if (!raw) {
        slots.push({ slot: i, occupied: false });
        continue;
      }
      const parsed = JSON.parse(raw);
      const st: GameState | undefined = parsed?.state;
      if (!st) {
        slots.push({ slot: i, occupied: false });
        continue;
      }
      slots.push({
        slot: i,
        occupied: true,
        savedAt: parsed.savedAt,
        scenarioName: st.scenarioName,
        countryId: st.playerCountryId,
        countryName: COUNTRY_META_MAP[st.playerCountryId]?.name ?? '未知',
        yearBC: st.yearBC,
        month: st.month,
        cityCount: getCountryCities(st, st.playerCountryId).length,
      });
    } catch {
      slots.push({ slot: i, occupied: false });
    }
  }
  return slots;
}

export function deleteSlot(slot: number): void {
  localStorage.removeItem(`${SLOT_PREFIX}${slot}`);
}

export function exportSaveJson(state: GameState): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), state: { ...state, battle: null } }, null, 2);
}

export function importSaveJson(text: string): GameState | null {
  try {
    const parsed = JSON.parse(text);
    const st = parsed?.state ?? parsed;
    if (st && st.cities && st.generals && st.countries && typeof st.playerCountryId === 'number') {
      return st as GameState;
    }
    return null;
  } catch {
    return null;
  }
}
