import Link from 'next/link';
import { Card, CardTitle } from '@/components/ui/Card';
import ExplicacioDesempats from '@/components/ExplicacioDesempats';
import { ancoraDesempat } from '@/lib/ancores';
import type { TaulaDesempat } from '@/lib/tiebreaker-tables';

const nf = (n: number) => (Number.isInteger(n) ? n.toString() : n.toLocaleString('ca-ES', { maximumFractionDigits: 2 }));
const signed = (key: string, n: number) => (key === 'spread' && n > 0 ? `+${nf(n)}` : nf(n));

/**
 * Una taula per cada desempat de la fase, per veure **d'on surten els
 * números**: a cada jugador, els rivals (o les partides) que hi aporten i quant.
 * Els jugadors empatats a punts van marcats: és on el desempat decideix.
 */
export default function TaulesDesempats({
  tournamentId,
  taules,
  actiu,
  hrefs,
  entryIdsVisibles,
}: {
  tournamentId: string;
  taules: TaulaDesempat[];
  /** Desempat de la sub-pestanya triada. */
  actiu: string;
  /** Enllaç de cada sub-pestanya (conserva fase, ronda i filtres). */
  hrefs: Record<string, string>;
  /** Si hi ha filtre de cerca, només aquests jugadors. */
  entryIdsVisibles?: Set<string> | null;
}) {
  if (taules.length === 0) {
    return <p className="text-sm text-ink-3 text-center py-10">Aquesta fase no té desempats configurats.</p>;
  }

  return (
    <div className="space-y-5">
      {/* Una sub-pestanya per cada desempat: se'n veu una taula cada vegada. */}
      <nav aria-label="Desempats" className="flex gap-1.5 overflow-x-auto pb-1">
        {taules.map((t) => (
          <Link
            key={t.key}
            href={hrefs[t.key] ?? '#'}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
              t.key === actiu ? 'bg-accent text-surface' : 'bg-surface-2 text-ink-2 hover:text-ink'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {taules.filter((t) => t.key === actiu).map((t) => {
        const files = entryIdsVisibles ? t.rows.filter((r) => entryIdsVisibles.has(r.entryId)) : t.rows;
        return (
          <section key={t.key} id={ancoraDesempat(t.key)} className="scroll-mt-28 space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <CardTitle>{t.label}</CardTitle>
              <span className="text-xs text-ink-3">{t.higherIsBetter ? 'Més és millor' : 'Menys és millor'}</span>
            </div>
            <ExplicacioDesempats desempats={[{ key: t.key, label: t.label, description: t.description }]} />
            <Card padding={false}>
              <ul className="divide-y divide-border">
                {files.map((f) => (
                  <li
                    key={f.entryId}
                    id={ancoraDesempat(t.key, f.entryId)}
                    className={`scroll-mt-28 px-3 py-2.5 target:bg-accent-tint ${f.empatAPunts ? 'border-l-4 border-accent' : 'border-l-4 border-transparent'}`}
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="w-7 text-center font-display font-bold text-ink-2 tabular-nums">{f.rank}</span>
                      <Link href={`/campionat/${tournamentId}/jugadors/${f.entryId}`} className="flex-1 min-w-0 font-medium text-ink hover:text-accent-ink">
                        {f.name}
                      </Link>
                      <span className="text-xs text-ink-3 tabular-nums">{nf(f.points)} pts</span>
                      <span className="font-display font-bold text-ink tabular-nums text-lg min-w-12 text-right">{signed(t.key, f.value)}</span>
                    </div>
                    {t.desglossat && f.terms.length > 0 && (
                      <p className="mt-1 ml-10 text-xs text-ink-3 leading-relaxed">
                        {f.terms.map((x, k) => (
                          <span key={k}>
                            {k > 0 && <span aria-hidden> · </span>}
                            <span className={x.counted ? '' : 'line-through opacity-60'}>
                            {x.entryId ? (
                              <Link href={`/campionat/${tournamentId}/jugadors/${x.entryId}`} className="hover:text-accent-ink">{x.label}</Link>
                            ) : x.label}{' '}
                            <span className="tabular-nums text-ink-2">{signed(t.key, x.value)}</span>
                            {x.note && <span className="text-ink-3"> ({x.note})</span>}
                            </span>
                          </span>
                        ))}
                        {t.combine === 'avg' && <span className="text-ink-2"> → mitjana de {f.terms.filter((x) => x.counted).length}</span>}
                      </p>
                    )}
                    {t.desglossat && f.terms.length === 0 && (
                      <p className="mt-1 ml-10 text-xs text-ink-3">Encara no hi ha partides.</p>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
            {files.some((f) => f.empatAPunts) && (
              <p className="text-xs text-ink-3">La barra de color marca els jugadors empatats a punts: és on el desempat pot decidir.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
