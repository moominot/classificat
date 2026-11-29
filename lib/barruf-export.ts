import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  entries,
  matchAnswers,
  matchParticipants,
  matches,
  people,
  phases,
  questionDefinitions,
  rounds,
  tournaments,
} from '@/db/schema';
import { composePayload, type CampionatExtra } from '@/lib/barruf-payload';

export type { CampionatExtra } from '@/lib/barruf-payload';

/**
 * Carrega les dades d'una competició i en construeix el cos de
 * `POST /api/v1/campionats` del BARRUF (docs/api.md). La decisió de què
 * s'envia viu a `lib/barruf-payload.ts` (pura i amb tests).
 *
 * `baseUrl` és l'adreça pública de l'app: les imatges (`full`, `tauler`) han de
 * ser URL que el BARRUF pugui obrir; sense adreça pública no s'envien.
 */
export async function buildCampionatPayload(
  tournamentId: string,
  extra: CampionatExtra,
  opts: { baseUrl?: string | null } = {}
) {
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
  if (!tournament) throw new Error('Competició no trobada');

  const [faseRows, entryRows, roundRows, questionRows] = await Promise.all([
    db.select().from(phases).where(eq(phases.tournamentId, tournamentId)),
    db
      .select({ id: entries.id, displayName: people.displayName, barrufNumero: people.barrufNumero })
      .from(entries)
      .innerJoin(people, eq(people.id, entries.personId))
      .where(eq(entries.tournamentId, tournamentId)),
    db.select().from(rounds).where(eq(rounds.tournamentId, tournamentId)),
    db
      .select()
      .from(questionDefinitions)
      .where(eq(questionDefinitions.tournamentId, tournamentId))
      .orderBy(asc(questionDefinitions.order)),
  ]);

  const roundIds = roundRows.map((r) => r.id);
  const matchRows = roundIds.length ? await db.select().from(matches).where(inArray(matches.roundId, roundIds)) : [];
  const matchIds = matchRows.map((m) => m.id);
  const participantRows = matchIds.length
    ? await db.select().from(matchParticipants).where(inArray(matchParticipants.matchId, matchIds))
    : [];
  const answerRows =
    questionRows.length && matchIds.length
      ? await db.select().from(matchAnswers).where(inArray(matchAnswers.matchId, matchIds))
      : [];

  return composePayload({
    tournament,
    extra,
    baseUrl: opts.baseUrl,
    plannedRounds: faseRows.length ? Math.max(...faseRows.map((f) => f.endRound)) : undefined,
    entries: entryRows,
    rounds: roundRows.map((r) => ({ id: r.id, number: r.number })),
    matches: matchRows,
    participants: participantRows.map((p) => ({
      id: p.id,
      matchId: p.matchId,
      entryId: p.entryId,
      seat: p.seat,
      score: p.score,
      rank: p.rank,
      outcome: p.outcome,
    })),
    questions: questionRows,
    answers: answerRows,
  });
}
