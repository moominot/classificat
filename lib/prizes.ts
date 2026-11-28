/**
 * Premis d'un campionat.
 *
 * El llistat de premis possibles surt de la configuració del campionat: el
 * podi de la classificació general (sempre), una classificació per cada
 * pregunta marcada per al rànquing i una per cada etiqueta. L'admin tria
 * quins en tenen, l'ordre d'importància i si són acumulables.
 */

export const GENERAL_KEY = 'general';
export const GENERAL_PLACES = 3;
export const MAX_PLACES = 20;

export interface PrizeSetting {
  /** Hi ha premi per aquesta classificació. */
  enabled: boolean;
  /** Si és fals, qui ja ha guanyat un premi major en queda exclòs. */
  accumulable: boolean;
  /** Quants jugadors es premien (1r, 2n, 3r...). */
  places: number;
}

export interface PrizesConfig {
  /** Claus en ordre d'importància, de més a menys. */
  order: string[];
  settings: Record<string, PrizeSetting>;
}

/** Un premi possible, tal com es llista a Ajustos (de més a menys importància). */
export interface PrizeItem {
  key: string;
  label: string;
  tipus: 'general' | 'pregunta' | 'etiqueta';
  enabled: boolean;
  accumulable: boolean;
  places: number;
}

export const DEFAULT_SETTING: PrizeSetting = { enabled: false, accumulable: false, places: 1 };

/** Descarta el que no té sentit: claus repetides, places fora de rang, etc. */
export function sanitizeConfig(input: unknown): PrizesConfig {
  const obj = (input ?? {}) as Partial<PrizesConfig>;
  const order = Array.isArray(obj.order)
    ? [...new Set(obj.order.filter((k): k is string => typeof k === 'string' && k !== GENERAL_KEY))]
    : [];
  const settings: Record<string, PrizeSetting> = {};
  for (const [key, raw] of Object.entries(obj.settings ?? {})) {
    if (key === GENERAL_KEY || typeof raw !== 'object' || raw === null) continue;
    const places = Math.round(Number((raw as PrizeSetting).places));
    settings[key] = {
      enabled: !!(raw as PrizeSetting).enabled,
      accumulable: !!(raw as PrizeSetting).accumulable,
      places: Number.isFinite(places) ? Math.min(MAX_PLACES, Math.max(1, places)) : 1,
    };
  }
  return { order, settings };
}

// ─── Càlcul dels premiats ─────────────────────────────────────────────────────

export interface RankedEntry {
  entryId: string;
  name: string;
  /** Text opcional al costat del nom: la paraula, el total... */
  detail?: string;
}

export interface PrizeInput {
  key: string;
  label: string;
  places: number;
  accumulable: boolean;
  /** La classificació completa d'aquest premi, del millor al pitjor. */
  ranking: RankedEntry[];
}

export interface Winner extends RankedEntry {
  /** 1 = primer. */
  place: number;
}

export interface PrizeResult {
  key: string;
  label: string;
  places: number;
  accumulable: boolean;
  winners: Winner[];
  /** Haurien entrat al premi, però ja en tenien un de major i no és acumulable. */
  excluded: (RankedEntry & { because: string[] })[];
}

/**
 * Reparteix els premis en l'ordre donat (de més a menys importància). Un premi
 * no acumulable salta qui ja n'ha guanyat algun de major, i el deixa dit a
 * `excluded`; un d'acumulable el dóna igualment. El primer premi mai exclou ningú.
 */
export function computePrizes(inputs: PrizeInput[]): PrizeResult[] {
  const awarded = new Map<string, string[]>();
  const results: PrizeResult[] = [];

  for (const input of inputs) {
    const winners: Winner[] = [];
    const excluded: PrizeResult['excluded'] = [];

    for (const entry of input.ranking) {
      if (winners.length >= input.places) break;
      const previous = awarded.get(entry.entryId);
      if (previous && !input.accumulable) {
        excluded.push({ ...entry, because: previous });
        continue;
      }
      winners.push({ ...entry, place: winners.length + 1 });
    }

    for (const w of winners) awarded.set(w.entryId, [...(awarded.get(w.entryId) ?? []), `${w.place}r ${input.label}`]);
    results.push({
      key: input.key,
      label: input.label,
      places: input.places,
      accumulable: input.accumulable,
      winners,
      excluded,
    });
  }
  return results;
}

/**
 * Ordre final: la general sempre primera; després l'ordre guardat i, al
 * darrere, els premis nous que encara no s'havien ordenat (en l'ordre en
 * què arriben).
 */
export function orderKeys(candidateKeys: string[], saved: string[]): string[] {
  const known = new Set(candidateKeys);
  const ordered = saved.filter((k) => known.has(k));
  const rest = candidateKeys.filter((k) => !ordered.includes(k));
  return [...ordered, ...rest];
}
