import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { rounds, tournaments } from '@/db/schema';
import { canManageTournament, getCurrentAccount } from '@/lib/authz';
import { loadMetricHistory, type MetricHistoryRow } from '@/lib/db-helpers';
import {
  computePrizes,
  GENERAL_KEY,
  type PrizeInput,
  type RankedEntry,
} from '@/lib/prizes';
import { loadPrizeItems } from '@/lib/prizes-store';
import { loadStandings } from '@/lib/standings-service';
import PremisClient from './PremisClient';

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

  const [vista, { items, metriques, etiquetes }, totesRondes, [torneig]] = await Promise.all([
    loadStandings(id, { canManage }),
    loadPrizeItems(id),
    db.select({ status: rounds.status }).from(rounds).where(eq(rounds.tournamentId, id)),
    db.select({ status: tournaments.status }).from(tournaments).where(eq(tournaments.id, id)),
  ]);

  // Els premis es publiquen amb el campionat acabat; qui gestiona el pot veure abans.
  if (torneig?.status !== 'finished' && !canManage) {
    return <p className="text-sm text-ink-3 text-center py-20">Els premis es publicaran quan el campionat s&apos;hagi acabat.</p>;
  }

  if (!vista.visible) {
    return <p className="text-sm text-ink-3 text-center py-20">La classificació encara no està publicada.</p>;
  }

  const jugades = vista.standings.filter((s) => s.gamesPlayed > 0);
  const provisional = totesRondes.length === 0 || totesRondes.some((r) => r.status !== 'closed');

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

  return (
    <div className="space-y-4">
      {torneig?.status !== 'finished' && (
        <p className="text-xs text-ink-3 bg-surface-2 border border-border rounded-lg px-3 py-2">
          Premiats provisionals: el campionat encara no està acabat, així que els jugadors no veuen aquesta pestanya.
          Els premis es configuren a Configuració → Configura premis.
        </p>
      )}
      <PremisClient resultats={resultats} provisional={provisional} hiHaClassificacio={jugades.length > 0} />
    </div>
  );
}
