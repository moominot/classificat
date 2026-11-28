'use client';

import Badge from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { GENERAL_KEY, type PrizeResult } from '@/lib/prizes';

const ORDINALS = ['1r', '2n', '3r', '4t'];
const ordinal = (n: number) => ORDINALS[n - 1] ?? `${n}è`;

export default function PremisClient({
  resultats,
  provisional,
  hiHaClassificacio,
}: {
  resultats: PrizeResult[];
  provisional: boolean;
  hiHaClassificacio: boolean;
}) {
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="font-display font-bold text-lg text-ink">Premiats</h2>
        {provisional && hiHaClassificacio && (
          <p className="text-xs text-ink-3 bg-surface-2 border border-border rounded-lg px-3 py-2">
            Resultat provisional: el campionat encara no ha acabat (hi ha rondes sense tancar).
          </p>
        )}
        {!hiHaClassificacio ? (
          <p className="text-sm text-ink-3 text-center py-8">Encara no hi ha cap partida jugada.</p>
        ) : (
          resultats.map((r) => (
            <Card key={r.key}>
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <h3 className="font-semibold text-ink">{r.label}</h3>
                {r.key !== GENERAL_KEY && !r.accumulable && <Badge color="gray">No acumulable</Badge>}
              </div>
              {r.winners.length === 0 ? (
                <p className="text-sm text-ink-3">Encara no hi ha ningú.</p>
              ) : (
                <ol className="space-y-1.5">
                  {r.winners.map((w) => (
                    <li key={w.entryId} className="flex items-baseline gap-3">
                      <span className="w-8 font-display font-black text-accent-ink tabular-nums">{ordinal(w.place)}</span>
                      <span className="flex-1 min-w-0 font-semibold text-ink truncate">{w.name}</span>
                      {w.detail && <span className="text-sm text-ink-3 tabular-nums">{w.detail}</span>}
                    </li>
                  ))}
                </ol>
              )}
              {r.excluded.length > 0 && (
                <div className="mt-3 pt-2 border-t border-border space-y-0.5">
                  <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide">Exclosos</p>
                  {r.excluded.map((e) => (
                    <p key={e.entryId} className="text-xs text-ink-3">
                      {e.name}{e.detail ? ` (${e.detail})` : ''} — ja té {e.because.join(' i ')}
                    </p>
                  ))}
                </div>
              )}
            </Card>
          ))
        )}
      </section>

    </div>
  );
}
