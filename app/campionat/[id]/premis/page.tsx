import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { questionDefinitions, rounds } from '@/db/schema';
import { canManageTournament, getCurrentAccount } from '@/lib/authz';
import { loadMetricHistory, loadTags, type MetricHistoryRow } from '@/lib/db-helpers';
import {
  computePrizes,
  DEFAULT_SETTING,
  GENERAL_KEY,
  GENERAL_PLACES,
  orderKeys,
  type PrizeInput,
  type RankedEntry,
} from '@/lib/prizes';
import { getPrizesConfig } from '@/lib/prizes-store';
import { loadStandings } from '@/lib/standings-service';
import PremisClient, { type PremiConfig } from './PremisClient';

export const dynamic = 'force-dynamic';

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/**
 * Premis: el podi de la classificació general (sempre) i els premis opcionals
 * per altres classificacions (preguntes del rànquing) o per etiqueta, en
 * l'ordre d'importància que defineix l'admin. Es calcula amb la mateixa
 * classificació que veu qui mira la pàgina (docs/pla-rols.md §8.2).
 */
export default async function PremisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getCurrentAccount();
  const canManage = account ? await canManageTournament(account, id) : false;

  const [vista, preguntes, etiquetes, config, totesRondes] = await Promise.all([
    loadStandings(id, { canManage }),
    db.select().from(questionDefinitions).where(eq(questionDefinitions.tournamentId, id)).orderBy(asc(questionDefinitions.order)),
    loadTags(id),
    getPrizesConfig(id),
    db.select({ status: rounds.status }).from(rounds).where(eq(rounds.tournamentId, id)),
  ]);

  if (!vista.visible) {
    return <p className="text-sm text-ink-3 text-center py-20">La classificació encara no està publicada.</p>;
  }

  const jugades = vista.standings.filter((s) => s.gamesPlayed > 0);
  const provisional = totesRondes.length === 0 || totesRondes.some((r) => r.status !== 'closed');

  // Totes les classificacions que poden tenir premi, de més a menys importància.
  const metriques = preguntes.filter((q) => q.showInRanking && q.aggregate !== 'none');
  const candidats = [
    ...metriques.map((q) => ({ key: `q:${q.key}`, label: q.label, tipus: 'pregunta' as const })),
    ...etiquetes.map((t) => ({ key: `t:${t.id}`, label: `Etiqueta ${t.name}`, tipus: 'etiqueta' as const })),
  ];
  const ordre = orderKeys(candidats.map((c) => c.key), config.order);
  const candidatPerKey = new Map(candidats.map((c) => [c.key, c]));

  // Les classificacions de cada premi.
  const rankings = new Map<string, RankedEntry[]>();
  rankings.set(
    GENERAL_KEY,
    jugades.map((s) => ({ entryId: s.entryId, name: s.displayName, detail: `${fmt(s.points)} punts` }))
  );
  for (const t of etiquetes) {
    rankings.set(
      `t:${t.id}`,
      jugades
        .filter((s) => s.tagIds.includes(t.id))
        .map((s) => ({ entryId: s.entryId, name: s.displayName, detail: `${fmt(s.points)} punts` }))
    );
  }
  for (const q of metriques) {
    const paraula = q.type === 'wordvalue';
    const historial = paraula
      ? await loadMetricHistory(id, q.key, {
          onlyClosedRounds: vista.mode === 'closed_rounds',
          livePhaseIds: vista.livePhaseIds,
          upToRound: vista.mode === 'frozen_at' && vista.frozenRound !== null ? vista.frozenRound : undefined,
        })
      : new Map<string, MetricHistoryRow[]>();
    rankings.set(
      `q:${q.key}`,
      jugades
        .filter((s) => (s.metrics[q.key] ?? 0) !== 0)
        .sort((a, b) => (b.metrics[q.key] ?? 0) - (a.metrics[q.key] ?? 0))
        .map((s) => {
          let millor: MetricHistoryRow | null = null;
          if (paraula) for (const r of historial.get(s.entryId) ?? []) if (!millor || r.value > millor.value) millor = r;
          return {
            entryId: s.entryId,
            name: s.displayName,
            detail: paraula && millor ? `${(millor.word ?? '').toUpperCase()} (${fmt(millor.value)})` : fmt(s.metrics[q.key] ?? 0),
          };
        })
    );
  }

  const items: PremiConfig[] = [
    { key: GENERAL_KEY, label: 'Classificació general', tipus: 'general', enabled: true, accumulable: true, places: GENERAL_PLACES },
    ...ordre.map((key) => {
      const c = candidatPerKey.get(key)!;
      const s = config.settings[key] ?? DEFAULT_SETTING;
      return { key, label: c.label, tipus: c.tipus, enabled: s.enabled, accumulable: s.accumulable, places: s.places };
    }),
  ];

  const resultats = computePrizes(
    items
      .filter((i) => i.enabled)
      .map<PrizeInput>((i) => ({
        key: i.key,
        label: i.label,
        places: i.places,
        accumulable: i.accumulable,
        ranking: rankings.get(i.key) ?? [],
      }))
  );

  return <PremisClient tournamentId={id} canManage={canManage} items={items} resultats={resultats} provisional={provisional} hiHaClassificacio={jugades.length > 0} />;
}
