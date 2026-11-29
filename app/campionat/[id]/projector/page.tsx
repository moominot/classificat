import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { phases, questionDefinitions, rounds, tournaments } from '@/db/schema';
import { DEFAULT_VISIBILITY } from '@/db/types';
import { loadCombinedMatchRanking, loadEntrants, loadMetricHistory, loadRoundMatches, type MetricHistoryRow } from '@/lib/db-helpers';
import { loadStandings } from '@/lib/standings-service';
import Projector, { type Classificacio } from './Projector';

export const dynamic = 'force-dynamic';

/**
 * Vista per projectar a pantalla completa (aparellaments i classificació).
 *
 * Es calcula sempre com la veuen els jugadors, també per a qui gestiona: si
 * els aparellaments o els resultats encara no estan publicats, no es
 * projecten per error. La ronda és la darrera visible, o la de `?r=`.
 */
export default async function ProjectorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);

  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, id));
  const visibility = tournament?.visibility ?? DEFAULT_VISIBILITY;

  const totesRondes = await db.select().from(rounds).where(eq(rounds.tournamentId, id)).orderBy(asc(rounds.number));
  const amb = (r: (typeof totesRondes)[number]) => r.status !== 'draft' && (r.pairingsVisible ?? visibility.pairingsVisible);
  const disponibles = totesRondes.filter(amb);
  const demanada = sp.r ? parseInt(sp.r, 10) : NaN;
  const ronda = disponibles.find((r) => r.number === demanada) ?? disponibles[disponibles.length - 1] ?? null;

  let aparellaments: {
    ronda: number;
    fase: string | null;
    taules: { id: string; taula: number; jugadors: { nom: string; punts: number | null }[] }[];
  } | null = null;

  const [inscrits, vista, totesFases] = await Promise.all([
    loadEntrants(id),
    loadStandings(id, { canManage: false }),
    db.select().from(phases).where(eq(phases.tournamentId, id)),
  ]);

  if (ronda) {
    const resultatsVisibles = ronda.resultsVisible ?? visibility.resultsVisible;
    const nom = new Map(inscrits.map((e) => [e.id, e.displayName]));
    const partides = await loadRoundMatches(ronda.id);
    aparellaments = {
      ronda: ronda.number,
      fase: totesFases.find((f) => f.id === ronda.phaseId)?.name ?? null,
      taules: partides.map((p) => ({
        id: p.id,
        taula: p.tableNumber,
        jugadors: p.participants.map((x) => ({
          nom: nom.get(x.entryId) ?? '?',
          punts: resultatsVisibles && p.participants.length > 1 ? x.score : null,
        })),
      })),
    };
  }

  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  const nomDe = new Map(inscrits.map((e) => [e.id, e.displayName]));
  const classificacions: Classificacio[] = [];

  if (vista.visible && vista.standings.length > 0) {
    classificacions.push({
      id: 'general',
      titol: 'Classificació',
      columnes: [
        { label: '#' },
        { label: 'Jugador', ample: true },
        { label: 'Partides', dreta: true },
        { label: 'V-E-D', dreta: true, minW: '10rem' },
        { label: 'Punts', dreta: true, gran: true },
      ],
      files: vista.standings.map((s) => [
        String(s.rank), s.displayName, String(s.gamesPlayed), `${s.wins}-${s.draws}-${s.losses}`, fmt(s.points),
      ]),
    });

    // Una pantalla per cada pregunta marcada per al rànquing (Bingos, Millor jugada...).
    const preguntes = await db
      .select()
      .from(questionDefinitions)
      .where(eq(questionDefinitions.tournamentId, id))
      .orderBy(asc(questionDefinitions.order));
    const opcionsMetrica = {
      onlyClosedRounds: vista.mode === 'closed_rounds',
      livePhaseIds: vista.livePhaseIds,
      upToRound: vista.mode === 'frozen_at' && vista.frozenRound !== null ? vista.frozenRound : undefined,
    };
    for (const q of preguntes.filter((x) => x.showInRanking && x.aggregate !== 'none')) {
      const paraula = q.type === 'wordvalue';
      const historial = paraula ? await loadMetricHistory(id, q.key, opcionsMetrica) : new Map<string, MetricHistoryRow[]>();
      const files = [...vista.standings]
        .filter((s) => (s.metrics[q.key] ?? 0) !== 0)
        .sort((a, b) => (b.metrics[q.key] ?? 0) - (a.metrics[q.key] ?? 0))
        .map((s, i) => {
          if (!paraula) return [String(i + 1), s.displayName, fmt(s.metrics[q.key] ?? 0)];
          let millor: { value: number; word: string | null } | null = null;
          for (const r of historial.get(s.entryId) ?? []) if (!millor || r.value > millor.value) millor = r;
          return [String(i + 1), s.displayName, (millor?.word ?? '—').toUpperCase(), fmt(millor?.value ?? s.metrics[q.key] ?? 0)];
        });
      if (files.length === 0) continue;
      classificacions.push({
        id: q.key,
        titol: q.label,
        columnes: paraula
          ? [{ label: '#' }, { label: 'Jugador', ample: true }, { label: 'Paraula', minW: '18rem' }, { label: 'Punts', dreta: true, gran: true }]
          : [{ label: '#' }, { label: 'Jugador', ample: true }, { label: 'Total', dreta: true, gran: true }],
        files,
      });
    }

    const conjuntes = await loadCombinedMatchRanking(id, { ...opcionsMetrica });
    if (conjuntes.length > 0) {
      classificacions.push({
        id: 'partida-conjunta',
        titol: 'Millor partida conjunta',
        columnes: [
          { label: '#' },
          { label: 'Σ punts', dreta: true, gran: true },
          { label: 'Jugadors', ample: true },
          { label: 'Ronda', dreta: true },
        ],
        files: conjuntes.map((r, i) => [
          String(i + 1),
          fmt(r.combinedScore),
          r.participants.map((p) => `${nomDe.get(p.entryId) ?? '?'} (${fmt(p.score)})`).join(' · '),
          String(r.roundNumber),
        ]),
      });
    }

    if (vista.teamStandings && vista.teamStandings.length > 0) {
      classificacions.push({
        id: 'equips',
        titol: 'Equips',
        columnes: [{ label: '#' }, { label: 'Equip', ample: true }, { label: 'Punts', dreta: true, gran: true }],
        files: vista.teamStandings.map((t) => [String(t.rank), t.name, fmt(t.points)]),
      });
    }
  }

  return (
    <Projector
      nomCampionat={tournament?.name ?? ''}
      aparellaments={aparellaments}
      classificacions={classificacions}
      inicial={sp.v ?? 'aparellaments'}
      tournamentId={id}
    />
  );
}
