import type { TiebreakerContext, TiebreakerDef, TiebreakerExplanation, TiebreakerTerm } from '../types';
import { emptyValues, matchesOf, opponentsIn, pointsOf, resultNote, valueOfExplanation } from './utils';

/**
 * Desempats que miren com han anat els rivals.
 *
 * Tots tenen `opponentBased: true`, cosa que els deixa **fora de les fases amb
 * taules de més de dos** (docs/pla-rols.md §12.10): amb tres rivals per ronda,
 * "la força dels oponents" ja no vol dir el mateix i el número enganya més que
 * informa.
 */

/**
 * Com es tracten les rondes que un oponent no ha jugat (bye o absència).
 * - `half`: cada ronda no jugada val com un empat, i el bye de l'oponent
 *   deixa de comptar com una victòria.
 * - `virtual`: com `half`, i a més les rondes no jugades del propi jugador
 *   sumen un oponent virtual amb els mateixos punts que ell.
 */
type UnplayedMode = 'half' | 'virtual';

/** Un sumand per cada rival de cada partida jugada, amb els punts que aporta. */
function opponentTerms(ctx: TiebreakerContext, entryId: string, value: (opponentId: string) => number): TiebreakerTerm[] {
  return matchesOf(entryId, ctx.matches).flatMap((match) =>
    opponentsIn(match, entryId).map((o) => ({
      entryId: o.entryId,
      value: value(o.entryId),
      counted: true,
      note: resultNote(match, entryId),
    }))
  );
}

/**
 * Sumands del Buchholz d'`entryId` amb les rondes no jugades ajustades (bye o
 * absència). Sense dades de rondes al context (`roundCount`), cau al
 * comportament clàssic.
 */
function adjustedTerms(ctx: TiebreakerContext, entryId: string, mode: UnplayedMode): TiebreakerTerm[] {
  const { roundCount, drawValue } = ctx;
  if (roundCount === undefined || drawValue === undefined) return opponentTerms(ctx, entryId, (id) => pointsOf(ctx, id));

  const adjusted = (id: string) => {
    const unplayed = Math.max(0, roundCount - (ctx.realGames?.get(id) ?? 0));
    return pointsOf(ctx, id) - (ctx.byePoints?.get(id) ?? 0) + unplayed * drawValue;
  };

  const terms = opponentTerms(ctx, entryId, adjusted);
  if (mode === 'virtual') {
    const ownUnplayed = Math.max(0, roundCount - (ctx.realGames?.get(entryId) ?? 0));
    for (let i = 0; i < ownUnplayed; i++) {
      terms.push({ entryId: null, label: 'Oponent virtual', value: pointsOf(ctx, entryId), counted: true });
    }
  }
  return terms;
}

/** Descarta el millor i el pitjor valor, si n'hi ha almenys tres (Buchholz medià). */
function trimmed(terms: TiebreakerTerm[]): TiebreakerTerm[] {
  if (terms.length < 3) return terms;
  const order = terms.map((_, i) => i).sort((a, b) => terms[a].value - terms[b].value);
  const out = new Set([order[0], order[order.length - 1]]);
  return terms.map((t, i) => (out.has(i) ? { ...t, counted: false } : t));
}

/** `compute` d'un desempat és la combinació del seu desglossament: així no poden divergir. */
function computeFrom(explain: (ctx: TiebreakerContext, entryId: string) => TiebreakerExplanation) {
  return (ctx: TiebreakerContext) => {
    const values = emptyValues(ctx.entryIds);
    for (const entryId of ctx.entryIds) values.set(entryId, valueOfExplanation(explain(ctx, entryId)));
    return values;
  };
}

function unplayedVariant(mode: UnplayedMode, median: boolean): TiebreakerDef {
  const half = mode === 'half';
  const base = median ? 'Buchholz medià' : 'Buchholz';
  const explain = (ctx: TiebreakerContext, entryId: string): TiebreakerExplanation => {
    const terms = adjustedTerms(ctx, entryId, mode);
    return { terms: median ? trimmed(terms) : terms, combine: 'sum' };
  };
  return {
    key: `${median ? 'median_buchholz' : 'buchholz'}_${mode}`,
    label: `${base} (${half ? 'no jugades = ½' : 'oponent virtual'})`,
    description:
      `${median ? 'Buchholz medià' : 'Buchholz'} on cada ronda que un rival no ha jugat (bye o absència) val com un empat, i el bye del rival no compta com una victòria.` +
      (half
        ? ''
        : ' A més, cada ronda que tu no has jugat suma un oponent virtual amb els teus mateixos punts (aproximació al tractament FIDE; cal contrastar-la amb el text vigent).'),
    higherIsBetter: true,
    scopes: ['global', 'group'],
    opponentBased: true,
    explain,
    compute: computeFrom(explain),
  };
}

export const buchholzHalf = unplayedVariant('half', false);
export const buchholzVirtual = unplayedVariant('virtual', false);
export const medianBuchholzHalf = unplayedVariant('half', true);
export const medianBuchholzVirtual = unplayedVariant('virtual', true);

const buchholzExplain = (ctx: TiebreakerContext, entryId: string): TiebreakerExplanation => ({
  terms: opponentTerms(ctx, entryId, (id) => pointsOf(ctx, id)),
  combine: 'sum',
});

/** Suma dels punts dels oponents. */
export const buchholz: TiebreakerDef = {
  key: 'buchholz',
  label: 'Buchholz',
  description:
    'Suma dels punts de classificació de tots els rivals que has tingut. Mesura la duresa del calendari: qui ha jugat contra rivals més forts queda davant. El bye no hi suma res.',
  higherIsBetter: true,
  scopes: ['global', 'group'],
  opponentBased: true,
  explain: buchholzExplain,
  compute: computeFrom(buchholzExplain),
};

const medianExplain = (ctx: TiebreakerContext, entryId: string): TiebreakerExplanation => ({
  terms: trimmed(opponentTerms(ctx, entryId, (id) => pointsOf(ctx, id))),
  combine: 'sum',
});

/** Buchholz descartant el millor i el pitjor oponent. */
export const medianBuchholz: TiebreakerDef = {
  key: 'median_buchholz',
  label: 'Buchholz medià',
  description:
    "Com el Buchholz, però descartant el rival amb més punts i el que en té menys (si n'has tingut almenys tres). Així un sol rival excepcional o molt fluix no decideix l'empat.",
  higherIsBetter: true,
  scopes: ['global', 'group'],
  opponentBased: true,
  explain: medianExplain,
  compute: computeFrom(medianExplain),
};

const bergerExplain = (ctx: TiebreakerContext, entryId: string): TiebreakerExplanation => {
  const terms: TiebreakerTerm[] = [];
  for (const match of matchesOf(entryId, ctx.matches)) {
    const own = match.participants.find((p) => p.entryId === entryId);
    if (!own) continue;
    const weight = own.outcome === 'win' || own.outcome === 'bye' ? 1 : own.outcome === 'draw' ? 0.5 : 0;
    for (const opponent of opponentsIn(match, entryId)) {
      terms.push({
        entryId: opponent.entryId,
        value: weight * pointsOf(ctx, opponent.entryId),
        counted: true,
        note: weight === 1 ? 'V' : weight === 0.5 ? 'E ×½' : 'D',
      });
    }
  }
  return { terms, combine: 'sum' };
};

/** Sonneborn-Berger: punts dels oponents batuts, la meitat dels empatats. */
export const berger: TiebreakerDef = {
  key: 'berger',
  label: 'Sonneborn-Berger',
  description:
    'Suma dels punts de classificació dels rivals que has guanyat, més la meitat dels punts dels rivals amb qui has empatat. Premia haver guanyat els rivals forts.',
  higherIsBetter: true,
  scopes: ['global', 'group'],
  opponentBased: true,
  explain: bergerExplain,
  compute: computeFrom(bergerExplain),
};

/**
 * Encontre directe: no és un valor absolut, sinó una mini-lliga **entre els
 * empatats**. Per això es resol sobre el grup i no sobre tota la
 * classificació.
 */
export const directEncounter: TiebreakerDef = {
  key: 'direct_encounter',
  label: 'Encontre directe',
  description:
    "Es fa una mini-classificació només amb les partides que els empatats han jugat entre ells, i queda davant qui hi ha fet més punts. Si no s'han enfrontat, no desempata i es passa al criteri següent. Entre tres o més, compten les partides que hagin jugat entre ells encara que no s'hagin enfrontat tots.",
  higherIsBetter: true,
  scopes: ['global', 'group'],
  opponentBased: true,
  resolveGroup(entryIds, ctx) {
    const values = emptyValues(entryIds);
    const group = new Set(entryIds);

    for (const match of ctx.matches) {
      // Només compten les partides jugades íntegrament entre els empatats.
      if (match.participants.length < 2) continue;
      if (!match.participants.every((p) => group.has(p.entryId))) continue;
      if (!match.participants.every((p) => p.rank !== null)) continue;

      for (const participant of match.participants) {
        values.set(participant.entryId, (values.get(participant.entryId) ?? 0) + (participant.points ?? 0));
      }
    }
    return values;
  },
};
