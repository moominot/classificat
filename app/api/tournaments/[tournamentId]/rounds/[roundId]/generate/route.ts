import { carryPhaseIdsFor } from '@/lib/pairing/carry';
import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import { matchParticipants, matches, phases, roundAbsences, rounds } from '@/db/schema';
import type { PhaseConfig } from '@/db/types';
import { requireTournamentAccess } from '@/lib/authz';
import { generatePairings } from '@/lib/pairing/engine';
import { computeStandings } from '@/lib/pairing/standings';
import type { CsvMatchRow, Entrant, PairingContext, Phase as EnginePhase } from '@/lib/pairing/types';
import { loadByeSpread, loadEntrants, loadPreviousMatches, loadQuestionMetrics, loadScoredMatches } from '@/lib/db-helpers';
import { loadBracketGroups, splitGroupsConfig } from '@/lib/position-groups-service';
import { isPowerOfTwo } from '@/lib/position-split';
import { returnLegNumber } from '@/lib/return-leg';

type Params = { params: Promise<{ tournamentId: string; roundId: string }> };

export async function POST(req: Request, { params }: Params) {
  const { tournamentId, roundId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const [round] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), eq(rounds.tournamentId, tournamentId)));
  if (!round) return NextResponse.json({ error: 'Ronda no trobada' }, { status: 404 });
  if (round.status === 'closed') {
    return NextResponse.json({ error: 'La ronda ja està tancada' }, { status: 409 });
  }

  const existing = await db.select({ id: matches.id }).from(matches).where(eq(matches.roundId, roundId));
  if (existing.length > 0) {
    return NextResponse.json(
      { error: 'Aquesta ronda ja té aparellaments. Elimineu-los primer si voleu regenerar-los.' },
      { status: 409 }
    );
  }

  const [phase] = await db.select().from(phases).where(eq(phases.id, round.phaseId));
  if (!phase) return NextResponse.json({ error: 'Fase no trobada' }, { status: 404 });

  const body = await req.json().catch(() => ({}));

  // Eliminatòria per posicions: es juguen totes les partides, així que no
  // hi ha absències (qui abandona es dona de baixa i el rival fa bye), cal
  // haver tancat la fase anterior i els grups han de poder-se partir fins al
  // final (docs/eliminatoria-per-posicions.md §3.4).
  const split = splitGroupsConfig(phase);
  if (split) {
    const blocked = await splitGroupsBlocker(tournamentId, phase, round.number);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
  }

  const absentEntryIds: string[] = !split && Array.isArray(body.absentEntryIds)
    ? body.absentEntryIds.filter((x: unknown) => typeof x === 'string')
    : [];

  // Bye triat pel director (només amb mètodes automàtics; el motor valida la resta).
  const forcedByeEntryId: string | null =
    !split && typeof body.forcedByeEntryId === 'string' && !absentEntryIds.includes(body.forcedByeEntryId)
      ? body.forcedByeEntryId
      : null;

  // «No facis bye a qui encara no ha jugat cap partida» (opcional; no s'aplica a la primera ronda).
  const avoidByeWithoutGames = !split && body.avoidByeWithoutGames === true;

  // Aparellament manual: les taules ja vénen fetes (CSV o creades a l'app),
  // no les decideix el motor (lib/pairing/methods/manual.ts).
  const csvRows: CsvMatchRow[] | undefined = Array.isArray(body.rows)
    ? body.rows
        .map((r: unknown) => {
          const row = r as { tableNumber?: unknown; entryIds?: unknown };
          return {
            tableNumber: Number(row.tableNumber),
            entryIds: Array.isArray(row.entryIds) ? row.entryIds.filter((x: unknown) => typeof x === 'string') : [],
          };
        })
        .filter((r: CsvMatchRow) => Number.isInteger(r.tableNumber) && r.entryIds.length > 0)
    : undefined;

  const generated = await generateRound(tournamentId, round, phase, absentEntryIds, csvRows, forcedByeEntryId, avoidByeWithoutGames);

  // Anada i tornada: la tornada és l'anada amb els seients girats, així que
  // es genera alhora (i es crea, si encara no hi és) mentre no tingui
  // aparellaments.
  const returnNumber = returnLegNumber(phase, round.number);
  let returnLeg: Awaited<ReturnType<typeof generateRound>> | null = null;
  if (returnNumber !== null) {
    let [second] = await db
      .select()
      .from(rounds)
      .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.number, returnNumber)));
    if (!second) {
      second = { ...round, id: uuid(), number: returnNumber, status: 'draft', createdAt: new Date() };
      await db.insert(rounds).values(second);
    }
    const secondHasMatches =
      (await db.select({ id: matches.id }).from(matches).where(eq(matches.roundId, second.id)).limit(1)).length > 0;
    if (second.phaseId === phase.id && second.status !== 'closed' && !secondHasMatches) {
      returnLeg = await generateRound(tournamentId, second, phase, absentEntryIds, undefined, forcedByeEntryId, avoidByeWithoutGames);
    }
  }

  return NextResponse.json({ ...generated, returnLeg }, { status: 201 });
}

/**
 * Genera i desa els aparellaments d'una ronda. Les absències queden
 * anotades a la ronda i els byes neixen amb resultat.
 */
async function generateRound(
  tournamentId: string,
  round: typeof rounds.$inferSelect,
  phase: typeof phases.$inferSelect,
  absentEntryIds: string[],
  csvRows: CsvMatchRow[] | undefined,
  forcedByeEntryId: string | null = null,
  avoidByeWithoutGames = false
) {
  if (absentEntryIds.length > 0) {
    await db
      .insert(roundAbsences)
      .values(absentEntryIds.map((entryId) => ({ roundId: round.id, entryId })))
      .onConflictDoNothing();
  }

  const absent = new Set(absentEntryIds);
  const entrants: Entrant[] = (await loadEntrants(tournamentId)).filter(
    (e) => e.isActive && !absent.has(e.id)
  );

  // La classificació de partida inclou les fases que la fase actual arrossega.
  const carryPhaseIds = carryPhaseIdsFor(
    phase,
    await db.select({ id: phases.id, order: phases.order }).from(phases).where(eq(phases.tournamentId, tournamentId))
  );
  const scoredMatches = await loadScoredMatches(tournamentId, {
    phaseIds: [...carryPhaseIds, phase.id],
  });
  const { metrics, answers } = await loadQuestionMetrics(tournamentId);

  const standings = computeStandings({
    entryIds: entrants.map((e) => e.id),
    matches: scoredMatches,
    tiebreakers: phase.tiebreakers,
    questionMetrics: metrics,
    answers,
    byeSpread: await loadByeSpread(tournamentId),
  });

  const enginePhase: EnginePhase = {
    id: phase.id,
    tournamentId: phase.tournamentId,
    order: phase.order,
    name: phase.name,
    method: phase.method,
    config: phase.config,
    participantsPerMatch: phase.participantsPerMatch,
    scoring: phase.scoring,
    tiebreakers: phase.tiebreakers,
    standingsScope: phase.standingsScope,
    teamAggregation: phase.teamAggregation,
    startRound: phase.startRound,
    endRound: phase.endRound,
    isComplete: phase.isComplete,
  };

  const ctx: PairingContext = {
    phase: enginePhase,
    roundNumber: round.number,
    entrants,
    standings,
    previousMatches: await loadPreviousMatches(tournamentId),
    forcedByeEntryId,
    avoidByeWithoutGames,
  };

  const result = generatePairings(ctx, csvRows);

  // L'equip es desa a cada participació: és una instantània del moment de
  // jugar, perquè un canvi d'equip no reescrigui la història (§12.9).
  const teamByEntry = new Map(entrants.map((e) => [e.id, e.teamId ?? null]));

  const newMatches = result.matches.map((generated) => ({
    id: uuid(),
    roundId: round.id,
    tableNumber: generated.tableNumber,
    location: null,
    comments: null,
    createdAt: new Date(),
    entryIds: generated.entryIds,
  }));

  if (newMatches.length > 0) {
    await db.insert(matches).values(
      newMatches.map(({ entryIds: _entryIds, ...match }) => match)
    );

    await db.insert(matchParticipants).values(
      newMatches.flatMap((match) =>
        match.entryIds.map((entryId, seat) => ({
          id: uuid(),
          matchId: match.id,
          entryId,
          seat,
          // El bye ja té resultat: una taula d'un sol participant.
          rank: match.entryIds.length === 1 ? 1 : null,
          score: null,
          outcome: match.entryIds.length === 1 ? ('bye' as const) : null,
          points: match.entryIds.length === 1 ? phase.scoring.byePoints : null,
          teamId: teamByEntry.get(entryId) ?? null,
        }))
      )
    );
  }

  const nameByEntry = new Map(entrants.map((e) => [e.id, e]));

  return {
    roundId: round.id,
    roundNumber: round.number,
    matches: newMatches.map((m) => ({
      id: m.id,
      tableNumber: m.tableNumber,
      participants: m.entryIds.map((entryId) => ({
        entryId,
        displayName: nameByEntry.get(entryId)?.displayName ?? entryId,
      })),
    })),
    warnings: result.warnings,
    seedingOrder: (result.seedingOrder ?? []).map((entryId, i) => ({
      seed: i + 1,
      entryId,
      displayName: nameByEntry.get(entryId)?.displayName ?? entryId,
      rating: nameByEntry.get(entryId)?.rating ?? null,
    })),
  };
}

/**
 * Per què no es pot generar una ronda d'una eliminatòria per posicions, o
 * null si es pot.
 */
async function splitGroupsBlocker(
  tournamentId: string,
  phase: typeof phases.$inferSelect,
  roundNumber: number
): Promise<string | null> {
  // L'ordre pot tenir forats si s'ha esborrat alguna fase.
  const previous = (await db.select().from(phases).where(eq(phases.tournamentId, tournamentId)))
    .filter((p) => p.order < phase.order)
    .sort((a, b) => b.order - a.order)[0];
  if (previous && splitGroupsConfig(previous) && !previous.isComplete) {
    return `Cal tancar l'eliminatòria de la fase «${previous.name}» abans de començar aquesta.`;
  }

  if (roundNumber !== phase.startRound) return null;
  const { groups, outside } = await loadBracketGroups(tournamentId, phase);
  if (outside.length > 0) {
    return `No tenen cap de les etiquetes de la fase: ${outside.map((e) => e.displayName).join(', ')}.`;
  }
  const wrong = groups.filter((g) => !isPowerOfTwo(g.memberIds.length));
  if (wrong.length > 0) {
    return `No es pot començar: ${wrong
      .map((g) => `${g.name ?? 'el campionat'} té ${g.memberIds.length} jugadors`)
      .join(', ')}. Cal que cada grup en tingui 2, 4, 8, 16, 32…`;
  }
  return null;
}

