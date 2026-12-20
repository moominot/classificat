/**
 * Tests del motor d'aparellaments.
 * Executa amb: npx tsx lib/pairing/__tests__/engine.test.ts
 */

// S'importen els mètodes directament i no des de '../engine': el motor arrossega
// @echecs/swiss, que és només ESM i no es pot carregar amb tsx en mode CommonJS.
// La tria de mètode i la validació de mida de taula es proven per separat.
import { generateSwissPairings } from '../methods/swiss';
import { generateKingOfTheHillPairings } from '../methods/king-of-the-hill';
import { carryPhaseIdsFor } from '../carry';
import { gamesPlayed, withByeRules, withForcedBye } from '../utils/forced-bye';
import { generateRoundRobinPairings, bergerSchedule, roundRobinTotalRounds } from '../methods/round-robin';
import { supportsTableSize, tableSizeError } from '../validation';
import type {
  Entrant,
  GeneratedMatch,
  KingOfTheHillConfig,
  PairingContext,
  Phase,
  PhaseConfig,
  PreviousMatch,
  RoundRobinConfig,
  Standing,
  SwissConfig,
} from '../types';
import { DEFAULT_SCORING } from '@/db/types';

let failed = 0;

function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FALLA ${name}\n    obtingut: ${JSON.stringify(got)}\n    esperat:  ${JSON.stringify(want)}`);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeEntrant(id: string, groupId?: string): Entrant {
  return {
    id,
    tournamentId: 't1',
    personId: `person-${id}`,
    displayName: `Jugador ${id}`,
    isActive: true,
    groupId: groupId ?? null,
    teamId: null,
  };
}

function makeStanding(entryId: string, rank: number, points: number): Standing {
  return {
    entryId,
    rank,
    points,
    wins: points,
    losses: 0,
    draws: 0,
    byes: 0,
    gamesPlayed: points,
    metrics: { wins: points, spread: points * 10, total_score: 0, avg_score: 0 },
  };
}

function makePhase(
  method: Phase['method'],
  config: PhaseConfig,
  participantsPerMatch = 2
): Phase {
  return {
    id: 'phase1',
    tournamentId: 't1',
    order: 1,
    name: 'Fase de prova',
    method,
    config,
    participantsPerMatch,
    scoring: DEFAULT_SCORING,
    tiebreakers: ['spread', 'wins'],
    standingsScope: ['global'],
    startRound: 1,
    endRound: 10,
    isComplete: false,
  };
}

function makeCtx(
  phase: Phase,
  entrants: Entrant[],
  standings: Standing[],
  previousMatches: PreviousMatch[] = []
): PairingContext {
  return { phase, roundNumber: 1, entrants, standings, previousMatches };
}

const SWISS_CONFIG: SwissConfig = {
  method: 'swiss',
  avoidRematches: true,
  byeHandling: 'lowest_ranked',
  scoreGroupWindowSize: 2,
  carryStandingsFromPhaseIds: [],
  scope: 'all',
  tagIds: [],
  entryExclusions: [],
  seedingCriteria: ['points', 'elo', 'name'],
};

/** Tots els participants apareixen exactament un cop. */
function coversEveryone(matches: GeneratedMatch[], entryIds: string[]): boolean {
  const seen = matches.flatMap((m) => m.entryIds);
  return seen.length === entryIds.length && new Set(seen).size === entryIds.length;
}

// ─── Taula de Berger ──────────────────────────────────────────────────────────

console.log('\n=== Taula de Berger ===');
{
  const ids = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
  check('6 jugadors → 5 rondes', roundRobinTotalRounds(6, false), 5);

  const seen = new Set<string>();
  let repeats = 0;
  let complete = true;

  for (let round = 1; round <= 5; round++) {
    const matches = bergerSchedule(ids, round, false) ?? [];
    if (!coversEveryone(matches, ids)) complete = false;
    for (const match of matches) {
      const key = [...match.entryIds].sort().join(':');
      if (seen.has(key)) repeats++;
      seen.add(key);
    }
  }

  check('cada ronda aparella tothom', complete, true);
  check('cap revanxa en tot el round robin', repeats, 0);
  check('les 15 parelles possibles s\'han jugat', seen.size, 15);
  check('ronda més enllà del calendari', bergerSchedule(ids, 6, false), null);
}

console.log('\n=== Berger amb nombre imparell ===');
{
  const ids = ['P1', 'P2', 'P3', 'P4', 'P5'];
  const byesPerRound = [];
  for (let round = 1; round <= 5; round++) {
    const matches = bergerSchedule(ids, round, false) ?? [];
    byesPerRound.push(matches.filter((m) => m.entryIds.length === 1).length);
  }
  check('exactament un bye per ronda', byesPerRound, [1, 1, 1, 1, 1]);
}

// ─── Sistema suís ─────────────────────────────────────────────────────────────

console.log('\n=== Sistema suís ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 0));
  const result = generateSwissPairings(makeCtx(makePhase('swiss', SWISS_CONFIG), entrants, standings));

  check('3 taules amb 6 jugadors', result.matches.length, 3);
  check('tothom aparellat un sol cop', coversEveryone(result.matches, entrants.map((e) => e.id)), true);
  check('sense avisos', result.warnings.length, 0);
  check('taules numerades des d\'1', result.matches.map((m) => m.tableNumber).sort(), [1, 2, 3]);
}

console.log('\n=== Suís amb nombre imparell (bye) ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 0));
  const result = generateSwissPairings(makeCtx(makePhase('swiss', SWISS_CONFIG), entrants, standings));

  const byes = result.matches.filter((m) => m.entryIds.length === 1);
  check('hi ha un bye', byes.length, 1);
  check('el bye és per al darrer del sembrat', byes[0].entryIds, ['P5']);
  check('ningú es queda fora', coversEveryone(result.matches, entrants.map((e) => e.id)), true);
}

console.log('\n=== Suís amb revanxa inevitable ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4'].map((id) => makeEntrant(id));
  const standings = [
    makeStanding('P1', 1, 1), makeStanding('P2', 2, 1),
    makeStanding('P3', 3, 0), makeStanding('P4', 4, 0),
  ];
  // Tothom ha jugat contra tothom: qualsevol aparellament serà revanxa.
  const previous: PreviousMatch[] = [
    { roundNumber: 1, phaseId: 'phase1', entryIds: ['P1', 'P2'], ranks: [1, 2] },
    { roundNumber: 1, phaseId: 'phase1', entryIds: ['P3', 'P4'], ranks: [1, 2] },
    { roundNumber: 2, phaseId: 'phase1', entryIds: ['P1', 'P3'], ranks: [1, 2] },
    { roundNumber: 2, phaseId: 'phase1', entryIds: ['P2', 'P4'], ranks: [1, 2] },
    { roundNumber: 3, phaseId: 'phase1', entryIds: ['P1', 'P4'], ranks: [1, 2] },
    { roundNumber: 3, phaseId: 'phase1', entryIds: ['P2', 'P3'], ranks: [1, 2] },
  ];
  const result = generateSwissPairings(makeCtx(makePhase('swiss', SWISS_CONFIG), entrants, standings, previous));

  check('genera aparellaments igualment', result.matches.length, 2);
  check('i avisa de la revanxa', result.warnings[0]?.type, 'rematch_forced');
}

// ─── Rei del turó ─────────────────────────────────────────────────────────────

console.log('\n=== Rei del turó ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((id) => makeEntrant(id));
  const standings = [
    makeStanding('P1', 1, 5), makeStanding('P2', 2, 4), makeStanding('P3', 3, 3),
    makeStanding('P4', 4, 3), makeStanding('P5', 5, 2), makeStanding('P6', 6, 1),
  ];
  const config: KingOfTheHillConfig = {
    method: 'king_of_the_hill',
    topN: null,
    carryStandingsFromPhaseIds: [],
    scope: 'all',
    tagIds: [],
    entryExclusions: [],
  };
  const result = generateKingOfTheHillPairings(makeCtx(makePhase('king_of_the_hill', config), entrants, standings));

  check('1r amb 2n, 3r amb 4t, 5è amb 6è', result.matches.map((m) => m.entryIds), [
    ['P1', 'P2'], ['P3', 'P4'], ['P5', 'P6'],
  ]);
}

console.log('\n=== Rei del turó permet repetir enfrontaments ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4'].map((id) => makeEntrant(id));
  const standings = [makeStanding('P1', 1, 6), makeStanding('P2', 2, 4), makeStanding('P3', 3, 2), makeStanding('P4', 4, 0)];
  const config: KingOfTheHillConfig = {
    method: 'king_of_the_hill', topN: null, carryStandingsFromPhaseIds: [], scope: 'all', tagIds: [], entryExclusions: [],
  };
  // P1-P2 i P3-P4 ja s'han enfrontat a la ronda anterior.
  const previous: PreviousMatch[] = [
    { roundNumber: 1, phaseId: 'p', entryIds: ['P1', 'P2'], ranks: [1, 2] },
    { roundNumber: 1, phaseId: 'p', entryIds: ['P3', 'P4'], ranks: [1, 2] },
  ];
  const result = generateKingOfTheHillPairings(makeCtx(makePhase('king_of_the_hill', config), entrants, standings, previous));
  check('torna a aparellar 1-2 i 3-4', result.matches.map((m) => m.entryIds), [['P1', 'P2'], ['P3', 'P4']]);
  check('sense avisos de revanxa', result.warnings.length, 0);
}

console.log('\n=== Rei del turó: els byes no es repeteixen ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 5 - i));
  const config: KingOfTheHillConfig = {
    method: 'king_of_the_hill', topN: null, carryStandingsFromPhaseIds: [], scope: 'all', tagIds: [], entryExclusions: [],
  };
  const mk = (byeFor: string[]): PreviousMatch[] =>
    byeFor.map((id, i) => ({ roundNumber: i + 1, phaseId: 'p', entryIds: [id], ranks: [1] }));

  const senseBye = generateKingOfTheHillPairings(makeCtx(makePhase('king_of_the_hill', config), entrants, standings, []));
  check('bye per a l\'últim', senseBye.matches.find((m) => m.entryIds.length === 1)?.entryIds, ['P5']);

  const repetit = generateKingOfTheHillPairings(makeCtx(makePhase('king_of_the_hill', config), entrants, standings, mk(['P5'])));
  check('el bye passa a P4', repetit.matches.find((m) => m.entryIds.length === 1)?.entryIds, ['P4']);
  check('la resta, seguits', repetit.matches.filter((m) => m.entryIds.length === 2).map((m) => m.entryIds), [['P1', 'P2'], ['P3', 'P5']]);
  check('avisa del canvi de bye', repetit.warnings[0]?.type, 'bye_reassigned');

  const tots = generateKingOfTheHillPairings(
    makeCtx(makePhase('king_of_the_hill', config), entrants, standings, mk(['P5', 'P4', 'P3', 'P2', 'P1', 'P5']))
  );
  check('si tothom en té, el que menys (P4, 1 bye)', tots.matches.find((m) => m.entryIds.length === 1)?.entryIds, ['P4']);
}

console.log('\n=== Rei del turó hereta la classificació general ===');
{
  const phases = [{ id: 'a', order: 1 }, { id: 'b', order: 2 }, { id: 'k', order: 3 }, { id: 'z', order: 4 }];
  const koth = { method: 'king_of_the_hill', topN: null, carryStandingsFromPhaseIds: [], scope: 'all', tagIds: [], entryExclusions: [] } as KingOfTheHillConfig;
  check('totes les fases anteriors', carryPhaseIdsFor({ id: 'k', order: 3, config: koth }, phases), ['a', 'b']);
  check('sense la fase posterior ni ella mateixa', carryPhaseIdsFor({ id: 'k', order: 3, config: koth }, phases).includes('z'), false);
}

console.log('\n=== Herència de classificació (Suís) ===');
{
  const phases = [{ id: 'a', order: 1 }, { id: 'b', order: 2 }, { id: 'c', order: 3 }];
  const sw = (extra: object) => ({ ...SWISS_CONFIG, ...extra }) as SwissConfig;
  check('llistat antic (sense opció): només les marcades', carryPhaseIdsFor({ id: 'c', order: 3, config: sw({ carryStandingsFromPhaseIds: ['b'] }) }, phases), ['b']);
  check('hereta tot: totes les anteriors', carryPhaseIdsFor({ id: 'c', order: 3, config: sw({ inheritStandings: true }) }, phases), ['a', 'b']);
  check('no hereta: cap', carryPhaseIdsFor({ id: 'c', order: 3, config: sw({ inheritStandings: false, carryStandingsFromPhaseIds: ['b'] }) }, phases), []);
}

// ─── Taules de més de dos (§12.2) ─────────────────────────────────────────────

console.log('\n=== Taules de quatre ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 0));
  const config: RoundRobinConfig = { method: 'round_robin', scope: 'all', tagIds: [], doubleRound: false, tagExclusions: [] };
  const result = generateRoundRobinPairings(makeCtx(makePhase('round_robin', config, 4), entrants, standings));

  check('8 jugadors → 2 taules de 4', result.matches.map((m) => m.entryIds.length), [4, 4]);
  check('tothom assegut un sol cop', coversEveryone(result.matches, entrants.map((e) => e.id)), true);
}

console.log('\n=== Taules de quatre amb residu ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 0));
  const config: RoundRobinConfig = { method: 'round_robin', scope: 'all', tagIds: [], doubleRound: false, tagExclusions: [] };
  const result = generateRoundRobinPairings(makeCtx(makePhase('round_robin', config, 4), entrants, standings));

  check('6 jugadors → una taula de 4 i una de 2', result.matches.map((m) => m.entryIds.length), [4, 2]);
  check('i avisa de la taula incompleta', result.warnings.some((w) => w.type === 'uneven_table'), true);
}

console.log('\n=== Els mètodes d\'1v1 no accepten taules grans ===');
{
  // El suís es basa en la proximitat de punts entre dos: amb quatre a taula
  // val més aturar-se que inventar-se un aparellament (§13.1 #8).
  check('round robin admet taules de 4', supportsTableSize('round_robin', 4), true);
  check('manual admet taules de 4', supportsTableSize('manual', 4), true);
  check('el suís no', supportsTableSize('swiss', 4), false);
  check('el suís FIDE tampoc', supportsTableSize('swiss_fide', 4), false);
  check('ni el rei del turó', supportsTableSize('king_of_the_hill', 4), false);
  check('tots admeten 1v1', ['swiss', 'swiss_fide', 'king_of_the_hill', 'round_robin', 'manual'].every((m) => supportsTableSize(m as never, 2)), true);
  check('i ho explica', tableSizeError('swiss', 4)?.includes('només funciona amb taules de dos'), true);
}

// ─── Sorteig (Round Robin amb `randomDraw`) ───────────────────────────────────

/** Atzar reproduïble per a les proves (LCG). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function tagged(id: string, tagId: string): Entrant {
  return { ...makeEntrant(id), tagIds: [tagId] };
}

const DRAW_CONFIG: RoundRobinConfig = {
  method: 'round_robin', scope: 'intra_tag', tagIds: ['dalt', 'baix'], doubleRound: true, tagExclusions: [], randomDraw: true,
};

console.log('\n=== Sorteig dins de cada etiqueta ===');
{
  const entrants = [
    ...['A1', 'A2', 'A3', 'A4'].map((id) => tagged(id, 'dalt')),
    ...['B1', 'B2', 'B3', 'B4'].map((id) => tagged(id, 'baix')),
  ];
  const ctx = { ...makeCtx(makePhase('round_robin', DRAW_CONFIG), entrants, []), random: seeded(7) };
  const result = generateRoundRobinPairings(ctx);
  check('4 partides', result.matches.length, 4);
  check('tothom juga un cop', coversEveryone(result.matches, entrants.map((e) => e.id)), true);
  check('mai entre etiquetes', result.matches.every((m) => m.entryIds[0][0] === m.entryIds[1][0]), true);
  check('taules 1..4', result.matches.map((m) => m.tableNumber), [1, 2, 3, 4]);

  // Qualsevol rival és igual de probable: amb 4 jugadors, 1/3 cadascun.
  const counts: Record<string, number> = {};
  const random = seeded(42);
  const four = ['A1', 'A2', 'A3', 'A4'].map((id) => tagged(id, 'dalt'));
  for (let i = 0; i < 900; i++) {
    const r = generateRoundRobinPairings({ ...makeCtx(makePhase('round_robin', DRAW_CONFIG), four, []), random });
    const rival = r.matches.find((m) => m.entryIds.includes('A1'))!.entryIds.find((id) => id !== 'A1')!;
    counts[rival] = (counts[rival] ?? 0) + 1;
  }
  check('els tres rivals possibles surten', Object.keys(counts).sort(), ['A2', 'A3', 'A4']);
  check('amb freqüències semblants', Object.values(counts).every((c) => c > 240 && c < 360), true);
}
{
  const entrants = ['A1', 'A2', 'A3'].map((id) => tagged(id, 'dalt'));
  const result = generateRoundRobinPairings({ ...makeCtx(makePhase('round_robin', DRAW_CONFIG), entrants, []), random: seeded(1) });
  check('grup senar: una partida i un bye', result.matches.map((m) => m.entryIds.length).sort(), [1, 2]);
}

console.log('\n=== Tornada ===');
{
  const entrants = ['A1', 'A2', 'A3', 'A4'].map((id) => tagged(id, 'dalt'));
  const anada: PreviousMatch[] = [
    { roundNumber: 1, phaseId: 'phase1', entryIds: ['A3', 'A1'], ranks: [1, 2] },
    { roundNumber: 1, phaseId: 'phase1', entryIds: ['A2', 'A4'], ranks: [2, 1] },
    // D'una altra fase: no s'ha de copiar.
    { roundNumber: 1, phaseId: 'altra', entryIds: ['A1', 'A2'], ranks: [1, 2] },
  ];
  const ctx = { ...makeCtx(makePhase('round_robin', DRAW_CONFIG), entrants, [], anada), roundNumber: 2 };
  const result = generateRoundRobinPairings(ctx);
  check('mateixes parelles amb els seients girats', result.matches.map((m) => m.entryIds), [['A1', 'A3'], ['A4', 'A2']]);

  const senseA4 = entrants.map((e) => (e.id === 'A4' ? { ...e, isActive: false } : e));
  const abandonament = generateRoundRobinPairings({ ...ctx, entrants: senseA4 });
  check('si el rival ha abandonat, bye', abandonament.matches.map((m) => m.entryIds), [['A1', 'A3'], ['A2']]);
  check('i avisa', abandonament.warnings.some((w) => w.type === 'bye_reassigned'), true);

  const senseAnada = generateRoundRobinPairings({ ...ctx, previousMatches: [] });
  check("sense anada no genera res", senseAnada.matches.length, 0);

  const tercera = generateRoundRobinPairings({ ...ctx, roundNumber: 3 });
  check('una tercera ronda sobra', [tercera.matches.length, tercera.warnings[0]?.type], [0, 'incomplete_round_robin']);
}

console.log('\n=== Round Robin amb anada i tornada seguides ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4'].map((id) => makeEntrant(id));
  const config: RoundRobinConfig = {
    method: 'round_robin', scope: 'all', tagIds: [], doubleRound: true, tagExclusions: [], consecutiveLegs: true,
  };
  const phase = makePhase('round_robin', config);
  const anada1 = generateRoundRobinPairings({ ...makeCtx(phase, entrants, []), roundNumber: 1 });
  check('la ronda 1 és la 1a de Berger', anada1.matches.map((m) => m.entryIds), bergerSchedule(['P1', 'P2', 'P3', 'P4'], 1, false)!.map((m) => m.entryIds));

  const previous: PreviousMatch[] = anada1.matches.map((m) => ({ roundNumber: 1, phaseId: 'phase1', entryIds: m.entryIds, ranks: [1, 2] }));
  const tornada1 = generateRoundRobinPairings({ ...makeCtx(phase, entrants, [], previous), roundNumber: 2 });
  check('la ronda 2 és la tornada de la 1', tornada1.matches.map((m) => m.entryIds), anada1.matches.map((m) => [...m.entryIds].reverse()));

  const anada2 = generateRoundRobinPairings({ ...makeCtx(phase, entrants, [], previous), roundNumber: 3 });
  check('la ronda 3 és la 2a de Berger', anada2.matches.map((m) => m.entryIds), bergerSchedule(['P1', 'P2', 'P3', 'P4'], 2, false)!.map((m) => m.entryIds));

  // Sense el senyal, la doble volta antiga: la ronda 2 és la 2a de Berger.
  const antiga = generateRoundRobinPairings({ ...makeCtx(makePhase('round_robin', { ...config, consecutiveLegs: undefined }), entrants, []), roundNumber: 2 });
  check('les fases antigues no canvien', antiga.matches.map((m) => m.entryIds), bergerSchedule(['P1', 'P2', 'P3', 'P4'], 2, true)!.map((m) => m.entryIds));
}

console.log('\n=== Bye triat a mà ===');
{
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 0));
  const phase = makePhase('swiss', SWISS_CONFIG);
  const run = (forced: string | null, previous: PreviousMatch[] = []) =>
    withForcedBye({ ...makeCtx(phase, entrants, standings, previous), forcedByeEntryId: forced }, generateSwissPairings);

  const r = run('P1');
  const byes = r.matches.filter((m) => m.entryIds.length === 1);
  check('el bye és per al triat', byes.map((m) => m.entryIds), [['P1']]);
  check('ningú es queda fora', coversEveryone(r.matches, entrants.map((e) => e.id)), true);
  check('sense avisos', r.warnings.length, 0);

  check('sense triar, bye automàtic (P5)', run(null).matches.find((m) => m.entryIds.length === 1)?.entryIds, ['P5']);

  const repetit = run('P2', [{ roundNumber: 1, phaseId: 'p', entryIds: ['P2'], ranks: [1] }]);
  check('avisa si ja havia tingut bye', repetit.warnings.map((w) => w.type), ['bye_reassigned']);

  const parell = withForcedBye(
    { ...makeCtx(phase, entrants.slice(0, 4), standings), forcedByeEntryId: 'P1' },
    generateSwissPairings
  );
  check('amb nombre parell s\'ignora i avisa', [parell.matches.some((m) => m.entryIds.length === 1), parell.warnings.length], [false, 1]);

  const fora = run('PX');
  check('jugador que no juga: s\'ignora i avisa', [fora.matches.filter((m) => m.entryIds.length === 1).length, fora.warnings.length], [1, 1]);
}

console.log('\n=== Bye: evitar qui encara no ha jugat cap partida ===');
{
  const phase = makePhase('swiss', SWISS_CONFIG);
  const entrants = ['P1', 'P2', 'P3', 'P4', 'P5'].map((id) => makeEntrant(id));
  const standings = entrants.map((e, i) => makeStanding(e.id, i + 1, 5 - i));
  const jugada = (a: string, b: string, n = 1): PreviousMatch => ({ roundNumber: n, phaseId: 'p', entryIds: [a, b], ranks: [1, 2] });
  // P5 s'ha incorporat tard: no ha jugat res; la resta, sí
  const previ: PreviousMatch[] = [jugada('P1', 'P2'), jugada('P3', 'P4')];
  const ctx = (extra: Partial<PairingContext> = {}, p: PreviousMatch[] = previ): PairingContext => ({
    ...makeCtx(phase, entrants, standings, p), roundNumber: 2, ...extra,
  });
  const bye = (r: { matches: GeneratedMatch[] }) => r.matches.find((m) => m.entryIds.length === 1)?.entryIds[0];

  check('gamesPlayed: compta només partides amb resultat', [gamesPlayed('P1', previ), gamesPlayed('P5', previ)], [1, 0]);
  check('gamesPlayed: un bye no és una partida', gamesPlayed('P1', [{ roundNumber: 1, phaseId: 'p', entryIds: ['P1'], ranks: [1] }]), 0);
  check('gamesPlayed: sense resultat no compta', gamesPlayed('P1', [{ roundNumber: 1, phaseId: 'p', entryIds: ['P1', 'P2'], ranks: [null, null] }]), 0);

  check('sense l\'opció: el bye és per al darrer (P5, sense partides)', bye(withByeRules(ctx(), generateSwissPairings)), 'P5');

  const amb = withByeRules(ctx({ avoidByeWithoutGames: true }), generateSwissPairings);
  check('amb l\'opció: el bye passa al pitjor classificat que ja ha jugat (P4)', bye(amb), 'P4');
  check('tothom apareix un sol cop', coversEveryone(amb.matches, ['P1', 'P2', 'P3', 'P4', 'P5']), true);
  check('P5 juga la seva partida', amb.matches.some((m) => m.entryIds.length === 2 && m.entryIds.includes('P5')), true);
  check('avisa del canvi', [amb.warnings.some((w) => w.type === 'bye_reassigned' && w.message.includes('Jugador P5') && w.message.includes('Jugador P4'))], [true]);

  check('primera ronda (ningú ha jugat): no s\'aplica i no avisa', [
    bye(withByeRules({ ...ctx({ avoidByeWithoutGames: true }, []), roundNumber: 1 }, generateSwissPairings)),
    withByeRules({ ...ctx({ avoidByeWithoutGames: true }, []), roundNumber: 1 }, generateSwissPairings).warnings.length,
  ], ['P5', 0]);

  check('si el director tria el bye, mana ell', bye(withByeRules(ctx({ avoidByeWithoutGames: true, forcedByeEntryId: 'P5' }), generateSwissPairings)), 'P5');
  check('si el bye ja era d\'algú que ha jugat, no canvia', bye(withByeRules(ctx({ avoidByeWithoutGames: true }, [jugada('P1', 'P2'), jugada('P3', 'P5')]), generateSwissPairings)), 'P5');

  // Entre els que han jugat, abans qui no ha tingut cap bye
  const ambBye: PreviousMatch[] = [...previ, { roundNumber: 1, phaseId: 'p', entryIds: ['P4'], ranks: [1] }];
  check('prefereix qui menys byes ha tingut (P3, no P4)', bye(withByeRules(ctx({ avoidByeWithoutGames: true }, ambBye), generateSwissPairings)), 'P3');

  // Nombre parell: no hi ha bye i l'opció no fa res
  const parell = withByeRules({ ...ctx({ avoidByeWithoutGames: true }), entrants: entrants.slice(0, 4) }, generateSwissPairings);
  check('nombre parell: cap bye', parell.matches.filter((m) => m.entryIds.length === 1).length, 0);

  // Ningú de la resta ha jugat: no hi ha alternativa i es manté el bye per defecte
  const ningu: PreviousMatch[] = [{ roundNumber: 1, phaseId: 'p', entryIds: ['P1', 'P2'], ranks: [null, null] }];
  check('ningú ha jugat de debò: no s\'aplica', bye(withByeRules(ctx({ avoidByeWithoutGames: true }, ningu), generateSwissPairings)), 'P5');

  // Mètodes sense bye triable
  const rr = makePhase('round_robin', { method: 'round_robin', scope: 'all', tagIds: [], doubleRound: false } as unknown as PhaseConfig);
  const rrRes = withByeRules({ ...ctx({ avoidByeWithoutGames: true }), phase: rr }, generateRoundRobinPairings);
  check('totes contra totes: s\'ignora sense petar', Array.isArray(rrRes.matches), true);
}

console.log(failed === 0 ? '\n✓ Tots els tests passen.\n' : `\n✗ ${failed} fallades.\n`);
process.exit(failed === 0 ? 0 : 1);
