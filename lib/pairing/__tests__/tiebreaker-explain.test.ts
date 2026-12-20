/**
 * Els desglossos («d'on surt el número») dels desempats han de quadrar amb el valor real.
 * Executa amb: npx tsx lib/pairing/__tests__/tiebreaker-explain.test.ts
 */
import { computeStandingsDetailed } from '../standings';
import type { ScoredMatch } from '../standings';
import { resolveTiebreaker } from '../tiebreakers';
import { valueOfExplanation } from '../tiebreakers/utils';
import { DEFAULT_SCORING } from '@/db/types';

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`  ✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); }
  else console.log(`  ok   ${name}`);
}

const KEYS = [
  'wins', 'spread', 'total_score', 'avg_score',
  'buchholz', 'median_buchholz', 'berger',
  'buchholz_half', 'buchholz_virtual', 'median_buchholz_half', 'median_buchholz_virtual',
];

function game(id: string, round: number, a: string, b: string, sa: number, sb: number): ScoredMatch {
  const ra = sa > sb ? 1 : sa < sb ? 2 : 1;
  const rb = sb > sa ? 1 : sb < sa ? 2 : 1;
  const oa = sa > sb ? 'win' : sa < sb ? 'loss' : 'draw';
  const ob = sb > sa ? 'win' : sb < sa ? 'loss' : 'draw';
  return {
    id, roundId: `r${round}`, roundNumber: round, tableNumber: 1, scoring: DEFAULT_SCORING,
    participants: [
      { id: `${id}a`, entryId: a, seat: 1, rank: ra, score: sa, outcome: oa, points: null, teamId: null },
      { id: `${id}b`, entryId: b, seat: 2, rank: rb, score: sb, outcome: ob, points: null, teamId: null },
    ],
  } as ScoredMatch;
}
function bye(id: string, round: number, a: string): ScoredMatch {
  return {
    id, roundId: `r${round}`, roundNumber: round, tableNumber: 9, scoring: DEFAULT_SCORING,
    participants: [{ id: `${id}a`, entryId: a, seat: 1, rank: 1, score: null, outcome: 'win', points: null, teamId: null }],
  } as ScoredMatch;
}

console.log('\n=== Cas conegut (4 jugadors, 2 rondes) ===');
{
  const ids = ['A', 'B', 'C', 'D'];
  const matches = [game('m1', 1, 'A', 'B', 400, 300), game('m2', 1, 'C', 'D', 350, 350), game('m3', 2, 'A', 'C', 380, 360), game('m4', 2, 'B', 'D', 320, 340)];
  const { standings, ctx } = computeStandingsDetailed({ entryIds: ids, matches, tiebreakers: KEYS, byeSpread: 50 });
  const pts = Object.fromEntries(standings.map((s) => [s.entryId, s.points]));
  check('punts: A=2, D=1.5, C=0.5, B=0', pts, { A: 2, D: 1.5, C: 0.5, B: 0 });

  const bu = resolveTiebreaker('buchholz')!.explain!(ctx, 'A');
  check('Buchholz d\'A: B(0) + C(0.5) = 0.5', [bu.terms.map((t) => [t.entryId, t.value]), valueOfExplanation(bu)], [[['B', 0], ['C', 0.5]], 0.5]);

  const be = resolveTiebreaker('berger')!.explain!(ctx, 'A');
  check('Berger d\'A: guanya B(0) i C(0.5) = 0.5', [be.terms.map((t) => [t.entryId, t.value, t.note]), valueOfExplanation(be)], [[['B', 0, 'V'], ['C', 0.5, 'V']], 0.5]);

  const beC = resolveTiebreaker('berger')!.explain!(ctx, 'C');
  check('Berger de C: empata D(1.5)×½ + perd A', [beC.terms.map((t) => [t.entryId, t.value, t.note]), valueOfExplanation(beC)], [[['D', 0.75, 'E ×½'], ['A', 0, 'D']], 0.75]);

  const sp = resolveTiebreaker('spread')!.explain!(ctx, 'A');
  check('Spread d\'A: +100 i +20', [sp.terms.map((t) => [t.entryId, t.value]), valueOfExplanation(sp)], [[['B', 100], ['C', 20]], 120]);
  const av = resolveTiebreaker('avg_score')!.explain!(ctx, 'A');
  check('Mitjana d\'A: (400+380)/2 = 390', [av.combine, valueOfExplanation(av)], ['avg', 390]);
}

console.log('\n=== Buchholz medià: descarta el millor i el pitjor ===');
{
  // A juga contra B, C, D, E amb punts finals diferents
  const ids = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  const matches = [
    game('a1', 1, 'A', 'B', 300, 200), game('a2', 2, 'A', 'C', 300, 200), game('a3', 3, 'A', 'D', 300, 200), game('a4', 4, 'A', 'E', 300, 200),
    game('b1', 1, 'C', 'F', 300, 200), game('b2', 2, 'D', 'G', 300, 200), game('b3', 3, 'E', 'H', 300, 200),
    game('b4', 4, 'F', 'G', 300, 200), game('b5', 2, 'H', 'I', 300, 200),
  ];
  const { ctx } = computeStandingsDetailed({ entryIds: ids, matches, tiebreakers: ['median_buchholz'], byeSpread: 50 });
  const ex = resolveTiebreaker('median_buchholz')!.explain!(ctx, 'A');
  const descartats = ex.terms.filter((t) => !t.counted);
  check('en descarta exactament 2 (el millor i el pitjor)', descartats.length, 2);
  const vals = ex.terms.map((t) => t.value).sort((a, b) => a - b);
  check('els descartats són el mínim i el màxim', descartats.map((t) => t.value).sort((a, b) => a - b), [vals[0], vals[vals.length - 1]]);
  const poc = resolveTiebreaker('median_buchholz')!.explain!(ctx, 'F');
  check('amb menys de 3 rivals no es descarta res', poc.terms.every((t) => t.counted), true);
}

console.log('\n=== El desglossament quadra amb el valor calculat (proves aleatòries) ===');
{
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  let comparacions = 0;
  let divergents = 0;
  for (let t = 0; t < 40; t++) {
    const n = 5 + Math.floor(rnd() * 8);
    const ids = Array.from({ length: n }, (_, i) => `P${i}`);
    const rondes = 2 + Math.floor(rnd() * 5);
    const matches: ScoredMatch[] = [];
    let k = 0;
    for (let r = 1; r <= rondes; r++) {
      const ordre = [...ids].sort(() => rnd() - 0.5).filter(() => rnd() > 0.08); // algú s'absenta
      for (let i = 0; i + 1 < ordre.length; i += 2) {
        matches.push(game(`g${k++}`, r, ordre[i], ordre[i + 1], 250 + Math.floor(rnd() * 250), 250 + Math.floor(rnd() * 250) ));
      }
      if (ordre.length % 2 === 1) matches.push(bye(`b${k++}`, r, ordre[ordre.length - 1]));
    }
    // Un empat exacte de tant en tant
    if (matches.length > 2 && t % 3 === 0) { matches[0].participants[0].score = matches[0].participants[1].score; matches[0].participants.forEach((p) => { p.rank = 1; p.outcome = 'draw'; }); }
    const { ctx } = computeStandingsDetailed({ entryIds: ids, matches, tiebreakers: KEYS, byeSpread: 50 });
    for (const key of KEYS) {
      const def = resolveTiebreaker(key)!;
      const valors = def.compute!(ctx);
      for (const id of ids) {
        const e = def.explain!(ctx, id);
        const v = valueOfExplanation(e);
        comparacions++;
        if (Math.abs(v - (valors.get(id) ?? 0)) > 1e-9) {
          divergents++;
          if (divergents <= 5) console.error(`  ✗ ${key} ${id} (prova ${t}): desglossament ${v} ≠ ${valors.get(id)}`);
        }
      }
    }
  }
  check(`${comparacions} comparacions: cap divergència`, divergents, 0);
}

console.log('\n=== Tots els desempats amb valor tenen desglossament (excepte els de grup i les preguntes) ===');
{
  for (const key of KEYS) check(`${key} té explain`, typeof resolveTiebreaker(key)!.explain, 'function');
  check("l'encontre directe no en té (és una mini-lliga entre empatats)", typeof resolveTiebreaker('direct_encounter')!.explain, 'undefined');
}

console.log(failed === 0 ? '\n✓ Tots els tests passen.\n' : `\n✗ ${failed} fallades.\n`);
process.exit(failed === 0 ? 0 : 1);
