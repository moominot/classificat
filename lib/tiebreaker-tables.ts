import type { StandingsView } from '@/lib/standings-service';
import { resolveTiebreaker } from '@/lib/pairing/tiebreakers';

/**
 * Una taula per cada desempat de la fase: el valor de cada jugador i **d'on
 * surt** (els rivals i els punts que hi aporten), perquè es vegi d'un cop d'ull
 * per què algú va davant d'un altre. Es calcula amb la mateixa classificació que
 * veu qui mira (visibilitat i filtres inclosos), mai amb dades més ràpides.
 */

export { ancoraDesempat } from '@/lib/ancores';

export interface SumandTaula {
  /** Nom del rival, o «Bye», «Oponent virtual»… */
  label: string;
  /** El rival, per enllaçar-hi la fitxa. */
  entryId: string | null;
  value: number;
  counted: boolean;
  note?: string;
}

export interface FilaDesempat {
  entryId: string;
  name: string;
  rank: number;
  points: number;
  value: number;
  /** Comparteix els punts amb el jugador de sobre o de sota: és on el desempat decideix. */
  empatAPunts: boolean;
  terms: SumandTaula[];
}

export interface TaulaDesempat {
  key: string;
  label: string;
  description: string;
  higherIsBetter: boolean;
  combine: 'sum' | 'avg' | null;
  /** Si té desglossament per jugador; si no (p. ex. una pregunta), només es mostra el valor. */
  desglossat: boolean;
  rows: FilaDesempat[];
}

export function buildTiebreakerTables(view: StandingsView): TaulaDesempat[] {
  const ctx = view.tiebreakerContext;
  if (!ctx || !view.visible) return [];
  const nameOf = new Map(view.standings.map((s) => [s.entryId, s.displayName]));

  const tables: TaulaDesempat[] = [];
  for (const key of view.tiebreakerKeys ?? []) {
    const def = resolveTiebreaker(key);
    if (!def?.compute) continue; // l'encontre directe no té un valor per jugador
    const values = def.compute(ctx);

    const rows: FilaDesempat[] = view.standings.map((s, i, all) => {
      const e = def.explain?.(ctx, s.entryId);
      return {
        entryId: s.entryId,
        name: s.displayName,
        rank: s.rank,
        points: s.points,
        value: values.get(s.entryId) ?? s.metrics[key] ?? 0,
        empatAPunts: (i > 0 && all[i - 1].points === s.points) || (i < all.length - 1 && all[i + 1].points === s.points),
        terms: (e?.terms ?? []).map((t) => ({
          label: t.entryId ? (nameOf.get(t.entryId) ?? '?') : (t.label ?? ''),
          entryId: t.entryId,
          value: t.value,
          counted: t.counted,
          note: t.note,
        })),
      };
    });

    const probe = def.explain && view.standings[0] ? def.explain(ctx, view.standings[0].entryId) : null;
    tables.push({
      key,
      label: def.label,
      description: def.description,
      higherIsBetter: def.higherIsBetter,
      combine: probe?.combine ?? null,
      desglossat: !!def.explain,
      rows,
    });
  }
  return tables;
}
