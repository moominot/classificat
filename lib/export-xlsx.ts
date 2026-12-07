import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { groups, phases, questionDefinitions, rounds, teams, tournaments } from '@/db/schema';
import { loadEntrants, loadScoredMatches } from '@/lib/db-helpers';
import { resolveTiebreaker } from '@/lib/pairing/tiebreakers';
import { loadStandings } from '@/lib/standings-service';
import type { Cell, Sheet } from '@/lib/xlsx';

const BASE_METRICS: Record<string, string> = {
  wins: 'Victòries',
  spread: 'Diferència de punts',
  total_score: 'Punts a favor',
  avg_score: 'Mitjana de punts',
};

const OUTCOME_LABEL: Record<string, string> = {
  win: 'Victòria',
  draw: 'Empat',
  loss: 'Derrota',
  bye: 'Bye',
  forfeit: 'Incompareixença',
};

export interface XlsxExport {
  name: string;
  sheets: Sheet[];
}

/**
 * Tot el campionat en fulls de càlcul: classificació, jugadors i partides.
 *
 * Reutilitza `loadStandings` i el mateix sedàs de rondes, així que el que es
 * descarrega és exactament el que el visitant podria veure a la web: amb la
 * classificació amagada no s'exporta res (docs/pla-rols.md §8.3). Les dades de
 * contacte dels jugadors no hi surten mai.
 */
export async function buildChampionshipXlsx(
  tournamentId: string,
  opts: { canManage: boolean }
): Promise<XlsxExport | null> {
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
  if (!tournament) return null;

  const view = await loadStandings(tournamentId, { canManage: opts.canManage });
  if (!view.visible) return { name: tournament.name, sheets: [] };

  const [entrants, groupRows, teamRows, phaseRows, roundRows, questionRows, matches] = await Promise.all([
    loadEntrants(tournamentId),
    db.select().from(groups).where(eq(groups.tournamentId, tournamentId)),
    db.select().from(teams).where(eq(teams.tournamentId, tournamentId)),
    db.select().from(phases).where(eq(phases.tournamentId, tournamentId)).orderBy(asc(phases.order)),
    db.select().from(rounds).where(eq(rounds.tournamentId, tournamentId)).orderBy(asc(rounds.number)),
    db.select().from(questionDefinitions).where(eq(questionDefinitions.tournamentId, tournamentId)),
    loadScoredMatches(tournamentId, {
      onlyClosedRounds: view.mode === 'closed_rounds',
      livePhaseIds: view.livePhaseIds,
      upToRound: view.mode === 'frozen_at' && view.frozenRound !== null ? view.frozenRound : undefined,
    }),
  ]);

  const groupName = new Map(groupRows.map((g) => [g.id, g.name]));
  const teamName = new Map(teamRows.map((t) => [t.id, t.name]));
  const phaseName = new Map(phaseRows.map((p) => [p.id, p.name]));
  const roundInfo = new Map(roundRows.map((r) => [r.id, r]));
  const nameOf = new Map(entrants.map((e) => [e.id, e.displayName]));

  const metricLabel = (key: string) =>
    BASE_METRICS[key] ??
    questionRows.find((q) => q.key === key)?.label ??
    resolveTiebreaker(key)?.label ??
    key;

  // Columnes de mètriques: les habituals primer, la resta (desempats i
  // preguntes) per ordre alfabètic perquè no canviïn entre descàrregues.
  const metricKeys = [...new Set(view.standings.flatMap((s) => Object.keys(s.metrics)))].sort((a, b) => {
    const ia = Object.keys(BASE_METRICS).indexOf(a);
    const ib = Object.keys(BASE_METRICS).indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return a.localeCompare(b);
  });

  const standingsSheet: Sheet = {
    name: 'Classificació',
    header: ['Posició', 'Jugador', 'Equip', 'Punts', 'Partides', 'Victòries', 'Empats', 'Derrotes', 'Byes', ...metricKeys.map(metricLabel)],
    rows: view.standings.map((s) => [
      s.rank,
      s.displayName,
      s.teamId ? teamName.get(s.teamId) : null,
      s.points,
      s.gamesPlayed,
      s.wins,
      s.draws,
      s.losses,
      s.byes,
      ...metricKeys.map((key) => (s.metrics[key] !== undefined ? Math.round(s.metrics[key] * 1000) / 1000 : null)),
    ]),
  };

  const playersSheet: Sheet = {
    name: 'Jugadors',
    header: ['Jugador', 'Valoració', 'Grup', 'Equip', 'Actiu'],
    rows: [...entrants]
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ca'))
      .map((e): Cell[] => [
        e.displayName,
        e.rating ?? null,
        e.groupId ? groupName.get(e.groupId) : null,
        e.teamId ? teamName.get(e.teamId) : null,
        e.isActive ? 'Sí' : 'No',
      ]),
  };

  const matchRows: Cell[][] = [];
  const sortedMatches = [...matches].sort(
    (a, b) =>
      (roundInfo.get(a.roundId)?.number ?? 0) - (roundInfo.get(b.roundId)?.number ?? 0) || a.tableNumber - b.tableNumber
  );
  for (const match of sortedMatches) {
    const round = roundInfo.get(match.roundId);
    for (const p of match.participants) {
      matchRows.push([
        round?.number ?? null,
        round ? phaseName.get(round.phaseId) : null,
        match.tableNumber,
        nameOf.get(p.entryId) ?? '',
        p.rank,
        p.outcome ? (OUTCOME_LABEL[p.outcome] ?? p.outcome) : null,
        p.score,
      ]);
    }
  }
  const matchesSheet: Sheet = {
    name: 'Partides',
    header: ['Ronda', 'Fase', 'Taula', 'Jugador', 'Posició', 'Resultat', 'Puntuació'],
    rows: matchRows,
  };

  return { name: tournament.name, sheets: [standingsSheet, playersSheet, matchesSheet] };
}
