import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { matchAnswers, matchParticipants, matches, phases, questionDefinitions, rounds } from '@/db/schema';
import { loadEntrants, loadLivePhaseIds, loadScoredMatches, loadVisibleRoundIds } from '@/lib/db-helpers';
import { loadStandings } from '@/lib/standings-service';
import { ANCORES } from '@/lib/ancores';
import { computeStandings } from '@/lib/pairing/standings';
import type { MetricAnswer, QuestionMetric, ScoredMatch } from '@/lib/pairing/standings';

/**
 * Estadístiques d'una competició (pestanya «Estadístiques»).
 *
 * Tot es calcula en memòria a partir dels resultats i només amb les rondes que
 * qui mira pot veure (mateix criteri que la classificació, §8.2/§8.3): una
 * ronda amb els resultats amagats no es cola per aquí.
 */

export interface RecordRow {
  label: string;
  /** Valor principal, ja formatat. */
  value: string;
  detail: string;
  matchId?: string;
  /** Si el rècord surt d'una taula o llista de la mateixa pàgina, l'ancoratge on enllaçar. */
  anchor?: string;
}

export interface PlayerStat {
  entryId: string;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  avg: number;
  max: number;
  min: number;
  /** Desviació típica: com més baixa, més regular. */
  sd: number;
  avgSpread: number;
  bestStreak: number;
  bingos: number;
  bestWord: { word: string; points: number } | null;
}

export interface RankSeries {
  entryId: string;
  name: string;
  /** Posició després de cada ronda (mateixa longitud que `rounds`). */
  ranks: number[];
  points: number[];
}

export interface TournamentStats {
  visible: boolean;
  summary: {
    players: number;
    rounds: number;
    games: number;
    byes: number;
    totalPoints: number;
    avgScore: number;
    avgCombined: number;
    avgWinnerScore: number;
    avgMargin: number;
    draws: number;
    bingos: number | null;
  };
  roundNumbers: number[];
  perRound: Array<{ round: number; avgScore: number; maxScore: number; bingos: number | null; games: number }>;
  histogram: Array<{ from: number; to: number; count: number }>;
  marginHistogram: Array<{ from: number; to: number; count: number }>;
  series: RankSeries[];
  players: PlayerStat[];
  records: RecordRow[];
  topWords: Array<{ word: string; points: number; name: string; round: number; matchId: string }>;
  /** Totes les millors jugades registrades, de més a menys punts (llista completa). */
  words: Array<{ word: string; points: number; name: string; entryId: string; round: number; matchId: string }>;
  /** Els bingos de cada partida (només les partides amb la pregunta contestada). */
  bingoGames: Array<{
    matchId: string;
    round: number;
    table: number;
    players: Array<{ entryId: string; name: string; score: number | null; bingos: number }>;
  }>;
  /** Bingos totals per jugador (de més a menys), només amb algun bingo. */
  bingoPlayers: Array<{ entryId: string; name: string; bingos: number; games: number }>;
  seats: { first: { wins: number; games: number; avg: number }; second: { wins: number; games: number; avg: number } } | null;
  upsets: Array<{ winner: string; loser: string; gap: number; winnerRating: number; loserRating: number; round: number; matchId: string; score: string }>;
  ratingPoints: Array<{ name: string; rating: number; avg: number }>;
  hasBingos: boolean;
  hasWords: boolean;
}

const EMPTY: TournamentStats = {
  visible: false,
  summary: { players: 0, rounds: 0, games: 0, byes: 0, totalPoints: 0, avgScore: 0, avgCombined: 0, avgWinnerScore: 0, avgMargin: 0, draws: 0, bingos: null },
  roundNumbers: [],
  perRound: [],
  histogram: [],
  marginHistogram: [],
  series: [],
  players: [],
  records: [],
  topWords: [],
  words: [],
  bingoGames: [],
  bingoPlayers: [],
  seats: null,
  upsets: [],
  ratingPoints: [],
  hasBingos: false,
  hasWords: false,
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sdOf = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

function histogram(values: number[], step: number): Array<{ from: number; to: number; count: number }> {
  if (values.length === 0) return [];
  const lo = Math.floor(Math.min(...values) / step) * step;
  const hi = Math.floor(Math.max(...values) / step) * step;
  const bins = [];
  for (let from = lo; from <= hi; from += step) bins.push({ from, to: from + step - 1, count: 0 });
  for (const v of values) bins[Math.floor((v - lo) / step)].count += 1;
  return bins;
}

interface Answer {
  key: string;
  entryId: string;
  matchId: string;
  round: number;
  value: number | null;
  text: string | null;
}

export async function loadTournamentStats(tournamentId: string, opts: { canManage: boolean }): Promise<TournamentStats> {
  const view = await loadStandings(tournamentId, opts);
  if (!view.visible) return EMPTY;

  const [roundRows, phaseRows, entrants, allMatches, questions] = await Promise.all([
    db.select({ id: rounds.id, number: rounds.number }).from(rounds).where(eq(rounds.tournamentId, tournamentId)),
    db.select().from(phases).where(eq(phases.tournamentId, tournamentId)),
    loadEntrants(tournamentId),
    loadScoredMatches(tournamentId),
    db.select().from(questionDefinitions).where(eq(questionDefinitions.tournamentId, tournamentId)),
  ]);

  // Rondes visibles: qui gestiona ho veu tot; la resta, només les rondes amb
  // resultats públics (i fins a la ronda congelada, si n'hi ha).
  let allowed: Set<string> | null = null;
  if (!opts.canManage) {
    const live = view.mode === 'live' ? phaseRows.map((p) => p.id) : await loadLivePhaseIds(tournamentId);
    allowed = await loadVisibleRoundIds(tournamentId, live);
  }
  const numberByRound = new Map(roundRows.map((r) => [r.id, r.number]));
  const frozen = !opts.canManage && view.mode === 'frozen_at' ? view.frozenRound : null;
  const usable = allMatches.filter(
    (m) => (!allowed || allowed.has(m.roundId)) && (frozen === null || (numberByRound.get(m.roundId) ?? 0) <= frozen)
  );

  const roundOf = (m: ScoredMatch) => numberByRound.get(m.roundId) ?? 0;
  const done = usable.filter((m) => m.participants.length > 0 && m.participants.every((p) => p.rank !== null));
  const real = done.filter((m) => m.participants.length >= 2 && m.participants.every((p) => p.score !== null));
  const byes = done.filter((m) => m.participants.length === 1);
  if (done.length === 0) return { ...EMPTY, visible: true, summary: { ...EMPTY.summary, players: entrants.length } };

  const name = new Map(entrants.map((e) => [e.id, e.displayName]));
  const rating = new Map(entrants.map((e) => [e.id, e.rating ?? null]));
  const roundNumbers = [...new Set(done.map(roundOf))].sort((a, b) => a - b);

  // ── Respostes a preguntes (bingos, millor jugada) ──
  const qById = new Map(questions.map((q) => [q.id, q]));
  const ids = new Set(done.map((m) => m.id));
  const answerRows = await db
    .select({
      questionId: matchAnswers.questionId,
      numberValue: matchAnswers.numberValue,
      textValue: matchAnswers.textValue,
      entryId: matchParticipants.entryId,
      matchId: matches.id,
      roundId: matches.roundId,
    })
    .from(matchAnswers)
    .innerJoin(matchParticipants, eq(matchParticipants.id, matchAnswers.participantId))
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId));
  const answers: Answer[] = [];
  for (const a of answerRows) {
    const q = qById.get(a.questionId);
    if (!q || !ids.has(a.matchId)) continue;
    answers.push({ key: q.key, entryId: a.entryId, matchId: a.matchId, round: numberByRound.get(a.roundId) ?? 0, value: a.numberValue, text: a.textValue });
  }
  const bingoAnswers = answers.filter((a) => a.key === 'bingos' && a.value !== null);
  const wordAnswers = answers.filter((a) => a.key === 'best_word' && a.text && a.value !== null);
  const hasBingos = questions.some((q) => q.key === 'bingos');
  const hasWords = questions.some((q) => q.key === 'best_word');

  // ── Per jugador ──
  type Game = { round: number; score: number; opp: number; outcome: string | null; matchId: string };
  const gamesBy = new Map<string, Game[]>();
  for (const m of real) {
    for (const p of m.participants) {
      const others = m.participants.filter((o) => o !== p);
      const opp = mean(others.map((o) => o.score as number));
      const list = gamesBy.get(p.entryId) ?? [];
      list.push({ round: roundOf(m), score: p.score as number, opp, outcome: p.outcome, matchId: m.id });
      gamesBy.set(p.entryId, list);
    }
  }
  const players: PlayerStat[] = [];
  for (const [entryId, gs] of gamesBy) {
    gs.sort((a, b) => a.round - b.round);
    let streak = 0, best = 0;
    for (const g of gs) {
      streak = g.outcome === 'win' ? streak + 1 : 0;
      best = Math.max(best, streak);
    }
    const scores = gs.map((g) => g.score);
    const w = wordAnswers.filter((a) => a.entryId === entryId).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
    players.push({
      entryId,
      name: name.get(entryId) ?? 'Desconegut',
      games: gs.length,
      wins: gs.filter((g) => g.outcome === 'win').length,
      draws: gs.filter((g) => g.outcome === 'draw').length,
      losses: gs.filter((g) => g.outcome === 'loss').length,
      avg: mean(scores),
      max: Math.max(...scores),
      min: Math.min(...scores),
      sd: sdOf(scores),
      avgSpread: mean(gs.map((g) => g.score - g.opp)),
      bestStreak: best,
      bingos: bingoAnswers.filter((a) => a.entryId === entryId).reduce((s, a) => s + (a.value ?? 0), 0),
      bestWord: w ? { word: w.text as string, points: w.value as number } : null,
    });
  }
  players.sort((a, b) => b.avg - a.avg);

  // ── Resum ──
  const allScores = real.flatMap((m) => m.participants.map((p) => p.score as number));
  const winners = real.map((m) => Math.max(...m.participants.map((p) => p.score as number)));
  const margins = real.map((m) => {
    const s = m.participants.map((p) => p.score as number).sort((a, b) => b - a);
    return s[0] - s[1];
  });
  const combined = real.map((m) => m.participants.reduce((s, p) => s + (p.score as number), 0));
  const totalBingos = bingoAnswers.reduce((s, a) => s + (a.value ?? 0), 0);

  // ── Per ronda ──
  const perRound = roundNumbers.map((r) => {
    const ms = real.filter((m) => roundOf(m) === r);
    const sc = ms.flatMap((m) => m.participants.map((p) => p.score as number));
    return {
      round: r,
      avgScore: mean(sc),
      maxScore: sc.length ? Math.max(...sc) : 0,
      bingos: hasBingos ? bingoAnswers.filter((a) => a.round === r).reduce((s, a) => s + (a.value ?? 0), 0) : null,
      games: ms.length,
    };
  });

  // ── Evolució de la classificació, ronda a ronda ──
  const refPhase = [...phaseRows].sort((a, b) => b.order - a.order)[0];
  const metricDefs: QuestionMetric[] = questions
    .filter((q) => ['sum', 'avg', 'max', 'count'].includes(q.aggregate))
    .map((q) => ({ key: q.key, aggregate: q.aggregate as QuestionMetric['aggregate'] }));
  const metricKeys = new Set(metricDefs.map((d) => d.key));
  const metricAnswers = answers.filter((a) => metricKeys.has(a.key) && a.value !== null);
  const byeSpreadRows = await db.query.tournaments.findFirst({ where: (t, { eq: e }) => e(t.id, tournamentId), columns: { byeSpread: true } });
  const evolution = roundNumbers.map((r) =>
    computeStandings({
      entryIds: entrants.map((e) => e.id),
      matches: done.filter((m) => roundOf(m) <= r),
      tiebreakers: refPhase?.tiebreakers ?? [],
      questionMetrics: metricDefs,
      answers: metricAnswers.filter((a) => a.round <= r).map((a): MetricAnswer => ({ entryId: a.entryId, key: a.key, value: a.value as number })),
      byeSpread: byeSpreadRows?.byeSpread ?? 0,
    })
  );
  const played = new Set(done.flatMap((m) => m.participants.map((p) => p.entryId)));
  const series: RankSeries[] = [...played].map((entryId) => ({
    entryId,
    name: name.get(entryId) ?? 'Desconegut',
    ranks: evolution.map((st) => st.find((s) => s.entryId === entryId)?.rank ?? 0),
    points: evolution.map((st) => st.find((s) => s.entryId === entryId)?.points ?? 0),
  }));
  const finalRank = (s: RankSeries) => s.ranks[s.ranks.length - 1] || 9999;
  series.sort((a, b) => finalRank(a) - finalRank(b));

  // ── Rècords ──
  const records: RecordRow[] = [];
  const who = (m: ScoredMatch) => m.participants.map((p) => name.get(p.entryId) ?? '?').join(' – ');
  const fmtScore = (m: ScoredMatch) => m.participants.map((p) => p.score).join(' – ');
  const tag = (m: ScoredMatch) => `R${roundOf(m)} · taula ${m.tableNumber}`;
  if (real.length) {
    let top = { v: -1, m: real[0], who: '' };
    for (const m of real) for (const p of m.participants) if ((p.score as number) > top.v) top = { v: p.score as number, m, who: name.get(p.entryId) ?? '?' };
    records.push({ label: 'Puntuació més alta', value: String(top.v), detail: `${top.who} · ${tag(top.m)}`, matchId: top.m.id });

    const ci = combined.indexOf(Math.max(...combined));
    records.push({ label: 'Partida amb més punts (suma)', value: String(combined[ci]), detail: `${who(real[ci])} (${fmtScore(real[ci])}) · ${tag(real[ci])}`, matchId: real[ci].id });

    const bi = margins.indexOf(Math.max(...margins));
    records.push({ label: 'Victòria més àmplia', value: `+${margins[bi]}`, detail: `${who(real[bi])} (${fmtScore(real[bi])}) · ${tag(real[bi])}`, matchId: real[bi].id });

    const decisive = real.map((m, i) => ({ m, i })).filter(({ i }) => margins[i] > 0);
    if (decisive.length) {
      const ci2 = decisive.reduce((a, b) => (margins[b.i] < margins[a.i] ? b : a));
      records.push({ label: 'Victòria més ajustada', value: `+${margins[ci2.i]}`, detail: `${who(ci2.m)} (${fmtScore(ci2.m)}) · ${tag(ci2.m)}`, matchId: ci2.m.id });
      const lw = decisive.reduce((a, b) => (winners[b.i] < winners[a.i] ? b : a));
      records.push({ label: 'Victòria amb menys punts', value: String(winners[lw.i]), detail: `${who(lw.m)} (${fmtScore(lw.m)}) · ${tag(lw.m)}`, matchId: lw.m.id });
    }
    const ki = combined.indexOf(Math.min(...combined));
    records.push({ label: 'Partida amb menys punts (suma)', value: String(combined[ki]), detail: `${who(real[ki])} (${fmtScore(real[ki])}) · ${tag(real[ki])}`, matchId: real[ki].id });
  }
  const bestStreak = [...players].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  if (bestStreak && bestStreak.bestStreak > 1) records.push({ label: 'Ratxa de victòries més llarga', value: String(bestStreak.bestStreak), detail: bestStreak.name, anchor: bestStreak.games >= 2 ? ANCORES.jugador(bestStreak.entryId) : undefined });
  const regular = players.filter((p) => p.games >= 3).sort((a, b) => a.sd - b.sd)[0];
  if (regular) records.push({ label: 'Jugador més regular', value: `±${regular.sd.toFixed(0)}`, detail: `${regular.name} · mitjana ${regular.avg.toFixed(0)}`, anchor: regular.games >= 2 ? ANCORES.jugador(regular.entryId) : undefined });
  const volatile = players.filter((p) => p.games >= 3).sort((a, b) => b.sd - a.sd)[0];
  if (volatile && volatile !== regular) records.push({ label: 'Jugador més imprevisible', value: `±${volatile.sd.toFixed(0)}`, detail: `${volatile.name} · de ${volatile.min} a ${volatile.max}`, anchor: volatile.games >= 2 ? ANCORES.jugador(volatile.entryId) : undefined });
  let climb = { d: 0, s: null as RankSeries | null, r: 0 };
  for (const s of series) for (let i = 1; i < s.ranks.length; i++) {
    const d = s.ranks[i - 1] - s.ranks[i];
    if (s.ranks[i] > 0 && s.ranks[i - 1] > 0 && d > climb.d) climb = { d, s, r: roundNumbers[i] };
  }
  if (climb.s) records.push({ label: 'Major remuntada en una ronda', value: `+${climb.d} llocs`, detail: `${climb.s.name} · a la ronda ${climb.r}`, anchor: (players.find((p) => p.entryId === climb.s!.entryId)?.games ?? 0) >= 2 ? ANCORES.jugador(climb.s.entryId) : undefined });
  if (hasBingos && bingoAnswers.length) {
    const b = [...bingoAnswers].sort((a, c) => (c.value ?? 0) - (a.value ?? 0))[0];
    if ((b.value ?? 0) > 0) records.push({ label: 'Més bingos en una partida', value: String(b.value), detail: `${name.get(b.entryId) ?? '?'} · R${b.round}`, anchor: ANCORES.bingoPartida(b.matchId) });
    const bt = [...players].sort((a, c) => c.bingos - a.bingos)[0];
    if (bt && bt.bingos > 0) records.push({ label: 'Més bingos al campionat', value: String(bt.bingos), detail: bt.name, anchor: ANCORES.bingoJugador(bt.entryId) });
  }

  // ── Millors jugades ──
  const topWords = [...wordAnswers]
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    .slice(0, 10)
    .map((a) => ({ word: a.text as string, points: a.value as number, name: name.get(a.entryId) ?? '?', round: a.round, matchId: a.matchId }));

  const words = [...wordAnswers]
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.round - b.round)
    .map((a) => ({ word: a.text as string, points: a.value as number, name: name.get(a.entryId) ?? '?', entryId: a.entryId, round: a.round, matchId: a.matchId }));

  // ── Bingos de cada partida i per jugador ──
  const bingoMatchIds = new Set(bingoAnswers.map((a) => a.matchId));
  const bingoGames = done
    .filter((m) => bingoMatchIds.has(m.id))
    .map((m) => ({
      matchId: m.id,
      round: roundOf(m),
      table: m.tableNumber,
      players: m.participants.map((p) => ({
        entryId: p.entryId,
        name: name.get(p.entryId) ?? '?',
        score: p.score,
        bingos: bingoAnswers.filter((a) => a.matchId === m.id && a.entryId === p.entryId).reduce((sum, a) => sum + (a.value ?? 0), 0),
      })),
    }))
    .sort((a, b) => a.round - b.round || a.table - b.table);
  const bingoPlayers = players
    .filter((p) => p.bingos > 0)
    .map((p) => ({ entryId: p.entryId, name: p.name, bingos: p.bingos, games: p.games }))
    .sort((a, b) => b.bingos - a.bingos || a.name.localeCompare(b.name, 'ca'));

  // ── Torn de joc: qui ocupa el seient 1 ──
  const duels = real.filter((m) => m.participants.length === 2);
  let seats: TournamentStats['seats'] = null;
  if (duels.length >= 4) {
    const sorted = duels.map((m) => [...m.participants].sort((a, b) => a.seat - b.seat));
    seats = {
      first: { wins: sorted.filter(([a]) => a.outcome === 'win').length, games: sorted.length, avg: mean(sorted.map(([a]) => a.score as number)) },
      second: { wins: sorted.filter(([, b]) => b.outcome === 'win').length, games: sorted.length, avg: mean(sorted.map(([, b]) => b.score as number)) },
    };
  }

  // ── Sorpreses: victòries contra el pronòstic del BARRUF ──
  const upsets = duels
    .map((m) => {
      const w = m.participants.find((p) => p.outcome === 'win');
      const l = m.participants.find((p) => p.outcome === 'loss');
      const rw = w ? rating.get(w.entryId) : null;
      const rl = l ? rating.get(l.entryId) : null;
      if (!w || !l || rw == null || rl == null || rw >= rl) return null;
      return {
        winner: name.get(w.entryId) ?? '?', loser: name.get(l.entryId) ?? '?', gap: rl - rw,
        winnerRating: rw, loserRating: rl, round: roundOf(m), matchId: m.id, score: `${w.score} – ${l.score}`,
      };
    })
    .filter((u): u is NonNullable<typeof u> => u !== null)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 5);

  const ratingPoints = players
    .map((p) => ({ name: p.name, rating: rating.get(p.entryId) ?? null, avg: p.avg }))
    .filter((p): p is { name: string; rating: number; avg: number } => p.rating !== null);

  return {
    visible: true,
    summary: {
      players: entrants.length,
      rounds: roundNumbers.length,
      games: real.length,
      byes: byes.length,
      totalPoints: allScores.reduce((a, b) => a + b, 0),
      avgScore: mean(allScores),
      avgCombined: mean(combined),
      avgWinnerScore: mean(winners),
      avgMargin: mean(margins),
      draws: margins.filter((m) => m === 0).length,
      bingos: hasBingos ? totalBingos : null,
    },
    roundNumbers,
    perRound,
    histogram: histogram(allScores, 50),
    marginHistogram: histogram(margins, 25),
    series,
    players,
    records,
    topWords,
    words,
    bingoGames,
    bingoPlayers,
    seats,
    upsets,
    ratingPoints,
    hasBingos,
    hasWords,
  };
}
