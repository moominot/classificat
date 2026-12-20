import type { StandingsScopeKey, TiebreakerContext, TiebreakerDef, TiebreakerExplanation, TiebreakerTerm } from '../types';
import { matchesOf, resultNote } from './utils';

/**
 * Desempats que només ordenen per una mètrica ja calculada.
 *
 * És la idea del punt §12.1 del pla: si les mètriques es deriven dels
 * resultats i de les preguntes, un desempat no és més que "ordena per la
 * mètrica X". Per això afegir "desempat per bingos" no és programar res: la
 * pregunta declara la seva agregació i apareix aquí sola.
 */
export function metricTiebreaker(
  key: string,
  label: string,
  opts: {
    metric?: string;
    scopes?: StandingsScopeKey[];
    higherIsBetter?: boolean;
    description?: string;
  } = {}
): TiebreakerDef {
  const metric = opts.metric ?? key;
  return {
    key,
    label,
    description:
      opts.description ??
      `Es desempata per «${label}», que surt d'una de les preguntes del formulari de resultat.`,
    higherIsBetter: opts.higherIsBetter ?? true,
    scopes: opts.scopes ?? ['global', 'group', 'team'],
    opponentBased: false,
    compute(ctx) {
      const values = new Map<string, number>();
      for (const entryId of ctx.entryIds) {
        values.set(entryId, ctx.metrics.get(entryId)?.[metric] ?? 0);
      }
      return values;
    },
  };
}

/** Una fila per cada partida amb resultat de l'inscripció, per desglossar les mètriques de partides. */
function perGame(
  ctx: TiebreakerContext,
  entryId: string,
  term: (opts: { isBye: boolean; own: number; others: number[]; opponentId: string | null; note: string }) => TiebreakerTerm | null
): TiebreakerTerm[] {
  const terms: TiebreakerTerm[] = [];
  for (const match of matchesOf(entryId, ctx.matches)) {
    const own = match.participants.find((p) => p.entryId === entryId);
    if (!own) continue;
    const others = match.participants.filter((p) => p.entryId !== entryId);
    const t = term({
      isBye: match.participants.length === 1,
      own: own.score ?? 0,
      others: others.map((o) => o.score ?? 0),
      opponentId: others.length === 1 ? others[0].entryId : null,
      note: resultNote(match, entryId),
    });
    if (t) terms.push(t);
  }
  return terms;
}

const withExplain = (def: TiebreakerDef, explain: (ctx: TiebreakerContext, entryId: string) => TiebreakerExplanation): TiebreakerDef => ({ ...def, explain });

export const wins = withExplain(
  metricTiebreaker('wins', 'Victòries', {
    description: 'Nombre de partides guanyades. El bye (descans) compta com una victòria.',
  }),
  (ctx, entryId) => ({
    terms: perGame(ctx, entryId, ({ isBye, opponentId, note }) => ({
      entryId: opponentId,
      label: isBye ? 'Bye' : opponentId ? undefined : 'Taula',
      value: note === 'V' || isBye ? 1 : 0,
      counted: true,
      note,
    })),
    combine: 'sum',
  })
);

/**
 * Diferència de puntuació. Amb més de dos participants és la puntuació pròpia
 * menys **la mitjana dels altres** de la taula, de manera que a l'1v1 continua
 * sent exactament l'spread de tota la vida (§12.11).
 */
export const spread = withExplain(metricTiebreaker('spread', 'Diferència de punts', {
  description:
    'Per cada partida es calcula la diferència entre els teus punts i els punts en contra, i se sumen totes les diferències. Exemple: guanyes 420-380 (+40) i perds 350-400 (−50): diferència total −10. Si a la taula hi ha més de dos jugadors, es resta la mitjana dels altres. Cada bye suma la quantitat fixada per l\'organització (habitualment +50).',
}), (ctx, entryId) => ({
  terms: perGame(ctx, entryId, ({ isBye, own, others, opponentId, note }) => ({
    entryId: opponentId,
    label: isBye ? 'Bye' : opponentId ? undefined : 'Taula',
    value: isBye ? (ctx.byeSpread ?? 0) : own - (others.reduce((a, b) => a + b, 0) / Math.max(1, others.length)),
    counted: true,
    note,
  })),
  combine: 'sum',
}));

/** Suma de la puntuació pròpia (l'antic "cumulative"). */
const scoreTerms = (ctx: TiebreakerContext, entryId: string): TiebreakerTerm[] =>
  perGame(ctx, entryId, ({ isBye, own, opponentId, note }) =>
    isBye ? null : { entryId: opponentId, label: opponentId ? undefined : 'Taula', value: own, counted: true, note }
  );

export const totalScore = withExplain(
  metricTiebreaker('total_score', 'Punts a favor', {
    description: 'Suma de tots els punts que has fet a les partides, sense restar res. El bye no hi compta.',
  }),
  (ctx, entryId) => ({ terms: scoreTerms(ctx, entryId), combine: 'sum' })
);

/** Mitjana de puntuació per partida jugada, sense comptar els byes. */
export const avgScore = withExplain(
  metricTiebreaker('avg_score', 'Mitjana per partida', {
    description: 'Punts a favor dividits per les partides jugades (sense comptar el bye). Afavoreix la regularitat i no penalitza qui ha jugat menys partides.',
  }),
  (ctx, entryId) => ({ terms: scoreTerms(ctx, entryId), combine: 'avg' })
);
