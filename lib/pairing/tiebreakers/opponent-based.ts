import type { TiebreakerContext, TiebreakerDef } from '../types';
import { emptyValues, matchesOf, opponentPoints, opponentsIn, pointsOf } from './utils';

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

/**
 * Valors que cada oponent aporta al Buchholz d'`entryId`. Sense dades de
 * rondes al context (`roundCount`), cau al comportament clàssic.
 */
function adjustedOpponentPoints(ctx: TiebreakerContext, entryId: string, mode: UnplayedMode): number[] {
  const { roundCount, drawValue } = ctx;
  if (roundCount === undefined || drawValue === undefined) return opponentPoints(ctx, entryId);

  const adjusted = (id: string) => {
    const unplayed = Math.max(0, roundCount - (ctx.realGames?.get(id) ?? 0));
    return pointsOf(ctx, id) - (ctx.byePoints?.get(id) ?? 0) + unplayed * drawValue;
  };

  const values = matchesOf(entryId, ctx.matches).flatMap((match) =>
    opponentsIn(match, entryId).map((opponent) => adjusted(opponent.entryId))
  );

  if (mode === 'virtual') {
    const ownUnplayed = Math.max(0, roundCount - (ctx.realGames?.get(entryId) ?? 0));
    for (let i = 0; i < ownUnplayed; i++) values.push(pointsOf(ctx, entryId));
  }
  return values;
}

const sum = (values: number[]) => values.reduce((total, p) => total + p, 0);

/** Suma sense el millor i el pitjor valor, si n'hi ha almenys tres. */
function trimmedSum(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sum(sorted.length >= 3 ? sorted.slice(1, -1) : sorted);
}

function unplayedVariant(mode: UnplayedMode, median: boolean): TiebreakerDef {
  const half = mode === 'half';
  const base = median ? 'Buchholz medià' : 'Buchholz';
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
    compute(ctx) {
      const values = emptyValues(ctx.entryIds);
      for (const entryId of ctx.entryIds) {
        const points = adjustedOpponentPoints(ctx, entryId, mode);
        values.set(entryId, median ? trimmedSum(points) : sum(points));
      }
      return values;
    },
  };
}

export const buchholzHalf = unplayedVariant('half', false);
export const buchholzVirtual = unplayedVariant('virtual', false);
export const medianBuchholzHalf = unplayedVariant('half', true);
export const medianBuchholzVirtual = unplayedVariant('virtual', true);

/** Suma dels punts dels oponents. */
export const buchholz: TiebreakerDef = {
  key: 'buchholz',
  label: 'Buchholz',
  description:
    'Suma dels punts de classificació de tots els rivals que has tingut. Mesura la duresa del calendari: qui ha jugat contra rivals més forts queda davant. El bye no hi suma res.',
  higherIsBetter: true,
  scopes: ['global', 'group'],
  opponentBased: true,
  compute(ctx) {
    const values = emptyValues(ctx.entryIds);
    for (const entryId of ctx.entryIds) {
      values.set(entryId, opponentPoints(ctx, entryId).reduce((sum, p) => sum + p, 0));
    }
    return values;
  },
};

/** Buchholz descartant el millor i el pitjor oponent. */
export const medianBuchholz: TiebreakerDef = {
  key: 'median_buchholz',
  label: 'Buchholz medià',
  description:
    "Com el Buchholz, però descartant el rival amb més punts i el que en té menys (si n'has tingut almenys tres). Així un sol rival excepcional o molt fluix no decideix l'empat.",
  higherIsBetter: true,
  scopes: ['global', 'group'],
  opponentBased: true,
  compute(ctx) {
    const values = emptyValues(ctx.entryIds);
    for (const entryId of ctx.entryIds) {
      const points = opponentPoints(ctx, entryId).sort((a, b) => a - b);
      // Amb menys de tres oponents no hi ha res a descartar.
      const trimmed = points.length >= 3 ? points.slice(1, -1) : points;
      values.set(entryId, trimmed.reduce((sum, p) => sum + p, 0));
    }
    return values;
  },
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
  compute(ctx) {
    const values = emptyValues(ctx.entryIds);
    for (const entryId of ctx.entryIds) {
      let total = 0;
      for (const match of matchesOf(entryId, ctx.matches)) {
        const own = match.participants.find((p) => p.entryId === entryId);
        if (!own) continue;
        const weight = own.outcome === 'win' || own.outcome === 'bye' ? 1 : own.outcome === 'draw' ? 0.5 : 0;
        if (weight === 0) continue;
        for (const opponent of opponentsIn(match, entryId)) {
          total += weight * pointsOf(ctx, opponent.entryId);
        }
      }
      values.set(entryId, total);
    }
    return values;
  },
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
