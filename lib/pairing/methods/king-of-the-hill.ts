import type {
  GeneratedMatch,
  KingOfTheHillConfig,
  PairingContext,
  PairingEngineResult,
  PairingWarning,
  PreviousMatch,
  Standing,
} from '../types';
import { countByes, hasPlayed } from '../utils/rematch';
import { partitionByTags } from './tag-partition';
import { buildEntryExclusionSets } from './exclusion-partition';
import type { EntryPairExclusion } from '@/db/types';

/**
 * Rei del turó: 1r contra 2n, 3r contra 4t, etc., segons la classificació
 * (la heretada de la fase anterior, vegeu lib/pairing/carry.ts).
 *
 * Les revanxes es permeten: el rei del turó torna a enfrontar qui té al costat
 * a la classificació, ronda rere ronda. Només es respecten les exclusions que
 * l'admin ha posat a mà ("evitar" es relaxa si cal, "prohibir" mai).
 *
 * Amb un nombre senar, el bye és per al pitjor classificat que encara no n'ha
 * tingut cap: els byes no es repeteixen.
 *
 * Només 1 contra 1: amb taules de més de dos, "el següent de la llista" deixa
 * de definir un enfrontament.
 */
export function generateKingOfTheHillPairings(ctx: PairingContext): PairingEngineResult {
  const config = ctx.phase.config as KingOfTheHillConfig;

  // Cada etiqueta triada fa el seu propi "rei del turó" independent — topN
  // s'aplica dins de cada bossa, no al conjunt sencer (docs/pla-rols.md
  // §13.1 #8, Fase 2).
  if (config.scope === 'intra_tag') {
    const active = ctx.entrants.filter((e) => e.isActive);
    const { partitions, warnings: tagWarnings } = partitionByTags(active, config.tagIds ?? []);

    const matches: GeneratedMatch[] = [];
    const warnings: PairingWarning[] = [...tagWarnings];

    for (const entryIds of partitions.values()) {
      if (entryIds.length <= 1) {
        if (entryIds.length === 1) {
          warnings.push({
            type: 'no_pairings_possible',
            message: 'Una etiqueta té un sol jugador actiu: no hi ha cap aparellament possible.',
            affectedEntryIds: entryIds,
          });
          matches.push({ tableNumber: -1, entryIds });
        }
        continue;
      }
      const idSet = new Set(entryIds);
      const poolStandings = ctx.standings.filter((s) => idSet.has(s.entryId));
      const result = pairPool(poolStandings, ctx.previousMatches, config.topN, config.entryExclusions);
      matches.push(...result.matches);
      warnings.push(...result.warnings);
    }

    renumberTables(matches);
    return { matches, warnings };
  }

  return pairPool(ctx.standings, ctx.previousMatches, config.topN, config.entryExclusions);
}

function pairPool(
  standings: Standing[],
  previousMatches: PreviousMatch[],
  topN: number | null | undefined,
  entryExclusions: EntryPairExclusion[] | undefined
): PairingEngineResult {
  const warnings: PairingWarning[] = [];
  const { avoidSet, forbidSet } = buildEntryExclusionSets(entryExclusions);

  // Les classificacions ja arriben ordenades i amb `rank` assignat: aquí només
  // cal respectar-ne l'ordre (abans es reordenava amb un comparador propi).
  let ordered = [...standings].sort((a, b) => a.rank - b.rank).map((s) => s.entryId);

  if (topN != null && topN > 0) {
    ordered = ordered.slice(0, topN);
  }

  if (ordered.length <= 1) {
    if (ordered.length === 1) {
      warnings.push({
        type: 'no_pairings_possible',
        message: 'Un sol jugador actiu: no hi ha cap aparellament possible.',
        affectedEntryIds: ordered,
      });
      return { matches: [{ tableNumber: -1, entryIds: ordered }], warnings };
    }
    return { matches: [], warnings };
  }

  // Amb un nombre senar, el bye és per al pitjor classificat que encara no
  // n'ha rebut cap: un bye no es pot repetir mentre algú no n'hagi tingut. Els
  // altres s'aparellen seguits (1-2, 3-4…) sense el que descansa.
  let byeId: string | null = null;
  if (ordered.length % 2 === 1) {
    const byes = new Map(ordered.map((id) => [id, countByes(id, previousMatches)]));
    const minByes = Math.min(...byes.values());
    byeId = [...ordered].reverse().find((id) => byes.get(id) === minByes)!;
    if (minByes > 0) {
      warnings.push({
        type: 'bye_reassigned',
        message: 'Tothom ja havia tingut un bye: s\'ha repetit el bye del jugador que menys en té.',
        affectedEntryIds: [byeId],
      });
    } else if (byeId !== ordered[ordered.length - 1]) {
      warnings.push({
        type: 'bye_reassigned',
        message: 'L\'últim classificat ja havia tingut un bye: el bye passa al següent que encara no en té.',
        affectedEntryIds: [byeId],
      });
    }
    ordered = ordered.filter((id) => id !== byeId);
  }

  const matches: GeneratedMatch[] = [];
  const paired = new Set<string>();
  let tableNumber = 1;

  for (let i = 0; i < ordered.length; i++) {
    const first = ordered[i];
    if (paired.has(first)) continue;

    const candidates = ordered.slice(i + 1).filter((id) => !paired.has(id));
    if (candidates.length === 0) {
      matches.push({ tableNumber: 0, entryIds: [first] });
      paired.add(first);
      continue;
    }

    // Primer, cap col·lisió amb una exclusió manual ("evitar" o "prohibir").
    let second = candidates.find((id) => !hasPlayed(first, id, avoidSet) && !hasPlayed(first, id, forbidSet));

    if (second === undefined) {
      // Es relaxa "evitar", però "prohibir" mai es relaxa.
      second = candidates.find((id) => !hasPlayed(first, id, forbidSet));
    }

    if (second === undefined) {
      // Tots els restants estan prohibits amb `first`: queda en bye.
      warnings.push({
        type: 'forbidden_bye',
        message: 'Sense cap parella permesa per una exclusió "prohibir": se li assigna bye.',
        affectedEntryIds: [first],
      });
      matches.push({ tableNumber: 0, entryIds: [first] });
      paired.add(first);
      continue;
    }

    if (hasPlayed(first, second, avoidSet)) {
      warnings.push({
        type: 'pair_excluded',
        message: 'No s\'ha pogut evitar una parella marcada com a "evitar". S\'ha permès excepcionalment.',
        affectedEntryIds: [first, second],
      });
    }

    matches.push({ tableNumber: tableNumber++, entryIds: [first, second] });
    paired.add(first);
    paired.add(second);
  }

  if (byeId) matches.push({ tableNumber: 0, entryIds: [byeId] });

  // Cada bye necessita una taula pròpia: amb exclusions "prohibir" hi pot
  // haver més d'un bye a la mateixa ronda.
  let nextByeTable = tableNumber;
  for (const match of matches) {
    if (match.entryIds.length === 1) match.tableNumber = nextByeTable++;
  }

  return { matches, warnings };
}

/** Renumera taula 1..N per a les jugades i deixa els byes a la darrera. */
function renumberTables(matches: GeneratedMatch[]): void {
  let tableNumber = 1;
  for (const match of matches) {
    if (match.entryIds.length > 1) match.tableNumber = tableNumber++;
  }
  let nextByeTable = tableNumber;
  for (const match of matches) {
    if (match.entryIds.length === 1) match.tableNumber = nextByeTable++;
  }
}
