import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { entries, entryClaims, tournaments } from '@/db/schema';
import { loadStandings } from '@/lib/standings-service';
import type { TournamentStatus } from '@/db/types';

/**
 * El «perfil» d'una persona (o d'un dispositiu): els seus campionats amb la
 * posició i les estadístiques de cadascun, i el total. Respecta la visibilitat
 * de cada campionat (com la resta de vistes per a jugadors, `canManage: false`):
 * si la classificació no és pública encara, no s'hi mostren números.
 */

export interface PerfilCampionat {
  tournamentId: string;
  name: string;
  status: TournamentStatus;
  entryId: string;
  /** `false` si la classificació encara no és pública. */
  visible: boolean;
  rank: number | null;
  points: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  spread: number | null;
}

export interface PerfilResum {
  campionats: PerfilCampionat[];
  totals: { campionats: number; partides: number; victories: number; derrotes: number; empats: number };
}

interface EntryRef { entryId: string; tournamentId: string; name: string; status: TournamentStatus }

async function resumDe(refs: EntryRef[]): Promise<PerfilResum> {
  // Un esborrany només l'ha de veure qui gestiona la competició.
  const visibles = refs.filter((r) => r.status !== 'draft');
  const cache = new Map<string, Awaited<ReturnType<typeof loadStandings>>>();
  const campionats: PerfilCampionat[] = [];

  for (const r of visibles) {
    let vista = cache.get(r.tournamentId);
    if (!vista) {
      vista = await loadStandings(r.tournamentId, { canManage: false });
      cache.set(r.tournamentId, vista);
    }
    const st = vista.visible ? vista.standings.find((s) => s.entryId === r.entryId) : undefined;
    campionats.push({
      tournamentId: r.tournamentId,
      name: r.name,
      status: r.status,
      entryId: r.entryId,
      visible: vista.visible,
      rank: st?.rank ?? null,
      points: st?.points ?? 0,
      gamesPlayed: st?.gamesPlayed ?? 0,
      wins: st?.wins ?? 0,
      losses: st?.losses ?? 0,
      draws: st?.draws ?? 0,
      spread: st && typeof st.metrics?.spread === 'number' ? st.metrics.spread : null,
    });
  }

  const sum = (f: (c: PerfilCampionat) => number) => campionats.reduce((a, c) => a + f(c), 0);
  return {
    campionats,
    totals: {
      campionats: campionats.length,
      partides: sum((c) => c.gamesPlayed),
      victories: sum((c) => c.wins),
      derrotes: sum((c) => c.losses),
      empats: sum((c) => c.draws),
    },
  };
}

/** Tots els campionats on participa una persona (amb compte). */
export async function loadPersonOverview(personId: string): Promise<PerfilResum> {
  const rows = await db
    .select({ entryId: entries.id, tournamentId: entries.tournamentId, name: tournaments.name, status: tournaments.status })
    .from(entries)
    .innerJoin(tournaments, eq(tournaments.id, entries.tournamentId))
    .where(eq(entries.personId, personId));
  return resumDe(rows.sort((a, b) => a.name.localeCompare(b.name, 'ca')));
}

/** El que aquest dispositiu ha dit que és (el «Sóc jo» de cada campionat). Només lectura. */
export async function loadDeviceOverview(deviceId: string): Promise<PerfilResum> {
  const rows = await db
    .select({ entryId: entries.id, tournamentId: entries.tournamentId, name: tournaments.name, status: tournaments.status })
    .from(entryClaims)
    .innerJoin(entries, eq(entries.id, entryClaims.entryId))
    .innerJoin(tournaments, eq(tournaments.id, entries.tournamentId))
    .where(and(eq(entryClaims.deviceId, deviceId), inArray(tournaments.status, ['registration', 'active', 'finished'] as TournamentStatus[])));
  return resumDe(rows.sort((a, b) => a.name.localeCompare(b.name, 'ca')));
}
