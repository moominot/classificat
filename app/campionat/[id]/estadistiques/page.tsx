import Link from 'next/link';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { canManageTournament, getCurrentAccount, getViewer } from '@/lib/authz';
import { loadTournamentStats } from '@/lib/stats-service';
import { ANCORES } from '@/lib/ancores';
import { ColumnChart, LineChart, ScatterChart, SERIES_COLORS } from './Charts';

export const dynamic = 'force-dynamic';

const nf = (n: number, d = 0) => n.toLocaleString('ca-ES', { maximumFractionDigits: d, minimumFractionDigits: d });

/** Targeta destacada. Amb `href`, tota la targeta és l'enllaç a la taula o llista d'on surt (sense cap text afegit). */
function Tile({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const cos = (
    <>
      <div className="text-xs text-ink-3">{label}</div>
      <div className="font-display text-2xl font-bold text-ink tabular-nums">{value}</div>
      {sub && <div className="text-xs text-ink-3 mt-0.5">{sub}</div>}
    </>
  );
  const base = 'block bg-surface border border-border rounded-2xl p-3';
  return href ? (
    <a href={href} className={`${base} transition-colors hover:border-accent`}>{cos}</a>
  ) : (
    <div className={base}>{cos}</div>
  );
}

function Legend({ items }: { items: Array<{ name: string; color: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-ink-2">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-[3px] rounded" style={{ background: i.color }} />
          {i.name}
        </li>
      ))}
    </ul>
  );
}

export default async function EstadistiquesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getCurrentAccount();
  const canManage = account ? await canManageTournament(account, id) : false;
  const [stats, viewer] = await Promise.all([loadTournamentStats(id, { canManage }), getViewer(id)]);

  if (!stats.visible) {
    return <div className="text-center py-20 text-ink-3 text-sm">Les estadístiques encara no estan publicades.</div>;
  }
  if (stats.summary.games === 0 && stats.summary.byes === 0) {
    return <div className="text-center py-20 text-ink-3 text-sm">Encara no hi ha partides jugades per mostrar estadístiques.</div>;
  }

  const s = stats.summary;
  const labels = stats.roundNumbers.map((r) => `R${r}`);

  // Evolució: els 8 primers de la classificació actual (+ el jugador que mira, si en té).
  const own = viewer.entryId ? stats.series.find((x) => x.entryId === viewer.entryId) : undefined;
  const top = stats.series.slice(0, 8);
  const shown = own && !top.includes(own) ? [...top.slice(0, 7), own] : top;
  const lineSeries = shown.map((p, i) => ({
    name: p.name,
    color: SERIES_COLORS[i % SERIES_COLORS.length],
    values: p.ranks,
    bold: p.entryId === viewer.entryId,
  }));
  const pointSeries = shown.map((p, i) => ({ name: p.name, color: SERIES_COLORS[i % SERIES_COLORS.length], values: p.points }));
  const maxIdx = stats.histogram.reduce((b, h, i, a) => (h.count > a[b].count ? i : b), 0);
  const withMin = stats.players.filter((p) => p.games >= 2);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile label="Partides jugades" value={nf(s.games)} sub={`${s.rounds} rondes · ${s.players} jugadors${s.byes ? ` · ${s.byes} byes` : ''}`} />
        <Tile label="Mitjana per jugador" value={nf(s.avgScore, 1)} sub={`Guanyador: ${nf(s.avgWinnerScore, 1)}`} href={withMin.length > 0 ? `#${ANCORES.jugadors}` : undefined} />
        <Tile label="Marge mitjà" value={nf(s.avgMargin, 1)} sub={s.draws ? `${s.draws} empat${s.draws > 1 ? 's' : ''}` : 'Cap empat'} />
        <Tile label={s.bingos !== null ? 'Bingos' : 'Punts totals'} value={nf(s.bingos ?? s.totalPoints)} sub={s.bingos !== null ? `${nf(s.bingos / Math.max(1, s.games), 2)} per partida` : `Suma: ${nf(s.avgCombined, 0)} per partida`} href={s.bingos !== null && stats.bingoGames.length > 0 ? `#${ANCORES.bingosPartides}` : undefined} />
      </div>

      {stats.series.length > 0 && stats.roundNumbers.length > 1 && (
        <Card>
          <CardHeader><CardTitle>Evolució de la classificació</CardTitle></CardHeader>
          <LineChart labels={labels} series={lineSeries} invert yLabel="Posició a la classificació després de cada ronda" />
          <Legend items={lineSeries} />
          <p className="text-xs text-ink-3 mt-2">Posició després de cada ronda. Es mostren els primers classificats{own ? ' i tu' : ''}.</p>
        </Card>
      )}

      {stats.series.length > 0 && stats.roundNumbers.length > 1 && (
        <Card>
          <CardHeader><CardTitle>Punts de classificació acumulats</CardTitle></CardHeader>
          <LineChart labels={labels} series={pointSeries} />
          <Legend items={pointSeries} />
        </Card>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <Card>
          <CardHeader><CardTitle>Distribució de puntuacions</CardTitle></CardHeader>
          <ColumnChart
            items={stats.histogram.map((h) => ({ label: String(h.from), value: h.count, tip: `${h.from}–${h.to} punts: ${h.count} puntuacions` }))}
            highlight={maxIdx}
          />
          <p className="text-xs text-ink-3 mt-2">Franges de 50 punts. La més freqüent, destacada.</p>
        </Card>
        <Card>
          <CardHeader><CardTitle>Marge de les victòries</CardTitle></CardHeader>
          <ColumnChart
            items={stats.marginHistogram.map((h) => ({ label: String(h.from), value: h.count, tip: `${h.from}–${h.to} punts de diferència: ${h.count} partides` }))}
            color="var(--color-p2)"
          />
          <p className="text-xs text-ink-3 mt-2">Diferència entre guanyador i segon, en franges de 25.</p>
        </Card>
      </div>

      {stats.perRound.length > 1 && (
        <div className="grid md:grid-cols-2 gap-5">
          <Card>
            <CardHeader><CardTitle>Mitjana de punts per ronda</CardTitle></CardHeader>
            <ColumnChart items={stats.perRound.map((r) => ({ label: `R${r.round}`, value: Math.round(r.avgScore), tip: `Ronda ${r.round}: mitjana ${nf(r.avgScore, 1)}, màxim ${r.maxScore}` }))} />
          </Card>
          {stats.hasBingos && (
            <Card>
              <CardHeader><CardTitle>Bingos per ronda</CardTitle></CardHeader>
              <ColumnChart color="var(--color-win)" items={stats.perRound.map((r) => ({ label: `R${r.round}`, value: r.bingos ?? 0, tip: `Ronda ${r.round}: ${r.bingos} bingos en ${r.games} partides` }))} />
            </Card>
          )}
        </div>
      )}

      {stats.records.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Rècords</CardTitle></CardHeader>
          <ul className="divide-y divide-border">
            {stats.records.map((r) => {
              const fila = (
                <>
                  <div className="min-w-0">
                    <div className="text-sm text-ink">{r.label}</div>
                    <div className="text-xs text-ink-3 truncate">{r.detail}</div>
                  </div>
                  <div className="font-display text-lg font-bold text-ink tabular-nums whitespace-nowrap">{r.value}</div>
                </>
              );
              const cls = 'py-2 flex items-baseline justify-between gap-3';
              return (
                <li key={r.label}>
                  {r.anchor ? (
                    <a href={`#${r.anchor}`} className={`${cls} hover:text-accent-ink`}>{fila}</a>
                  ) : r.matchId ? (
                    <Link href={`/campionat/${id}/partida/${r.matchId}`} className={`${cls} hover:text-accent-ink`}>{fila}</Link>
                  ) : (
                    <div className={cls}>{fila}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {stats.words.length > 0 && (
        <Card id={ANCORES.millorsJugades} className="scroll-mt-28">
          <CardHeader><CardTitle>Les millors jugades</CardTitle></CardHeader>
          <ol className="divide-y divide-border max-h-[28rem] overflow-y-auto">
            {stats.words.map((w, i) => (
              <li key={`${w.matchId}-${w.word}-${i}`} id={ANCORES.jugada(i)} className="scroll-mt-28 target:bg-accent-tint">
                <Link href={`/campionat/${id}/partida/${w.matchId}`} className="py-2 flex items-center gap-3 hover:text-accent-ink">
                  <span className="w-6 text-xs text-ink-3 tabular-nums">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-semibold uppercase tracking-wide text-ink">{w.word}</span>
                    <span className="block text-xs text-ink-3">{w.name} · R{w.round}</span>
                  </span>
                  <span className="font-display font-bold tabular-nums">{w.points}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {stats.hasBingos && stats.bingoGames.length > 0 && (
        <div className="grid md:grid-cols-2 gap-5">
          <Card id={ANCORES.bingosPartides} className="scroll-mt-28">
            <CardHeader><CardTitle>Bingos de cada partida</CardTitle></CardHeader>
            <ul className="divide-y divide-border max-h-[28rem] overflow-y-auto">
              {stats.bingoGames.map((g) => (
                <li key={g.matchId} id={ANCORES.bingoPartida(g.matchId)} className="scroll-mt-28 target:bg-accent-tint">
                  <Link href={`/campionat/${id}/partida/${g.matchId}`} className="py-2 flex items-center gap-3 hover:text-accent-ink">
                    <span className="w-14 text-xs text-ink-3 tabular-nums whitespace-nowrap">R{g.round} · T{g.table}</span>
                    <span className="flex-1 min-w-0 text-sm text-ink">
                      {g.players.map((p, k) => (
                        <span key={p.entryId} className="block sm:inline">
                          {k > 0 && <span className="hidden sm:inline text-ink-3"> – </span>}
                          {p.name}{p.score !== null && <span className="text-ink-3"> {p.score}</span>}
                        </span>
                      ))}
                    </span>
                    <span className="font-display font-bold tabular-nums whitespace-nowrap">
                      {g.players.map((p) => p.bingos).join(' – ')}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          {stats.bingoPlayers.length > 0 && (
            <Card id={ANCORES.bingosJugadors} className="scroll-mt-28">
              <CardHeader><CardTitle>Bingos per jugador</CardTitle></CardHeader>
              <ol className="divide-y divide-border max-h-[28rem] overflow-y-auto">
                {stats.bingoPlayers.map((p, i) => (
                  <li key={p.entryId} id={ANCORES.bingoJugador(p.entryId)} className="scroll-mt-28 target:bg-accent-tint">
                    <Link href={`/campionat/${id}/jugadors/${p.entryId}`} className="py-2 flex items-center gap-3 hover:text-accent-ink">
                      <span className="w-6 text-xs text-ink-3 tabular-nums">{i + 1}</span>
                      <span className="flex-1 min-w-0 text-sm text-ink">{p.name}<span className="block text-xs text-ink-3">{p.games} partides · {nf(p.bingos / Math.max(1, p.games), 2)} per partida</span></span>
                      <span className="font-display font-bold tabular-nums">{p.bingos}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      )}

      {stats.seats && (
        <Card>
          <CardHeader><CardTitle>Qui comença, guanya més?</CardTitle></CardHeader>
          <div className="grid grid-cols-2 gap-3">
            {([['Seient 1', stats.seats.first], ['Seient 2', stats.seats.second]] as const).map(([l, v]) => (
              <Tile key={l} label={l} value={`${nf((v.wins / v.games) * 100, 0)}% victòries`} sub={`${v.wins} de ${v.games} · mitjana ${nf(v.avg, 1)}`} />
            ))}
          </div>
          <p className="text-xs text-ink-3 mt-2">Només partides d&apos;1 contra 1. El seient és l&apos;ordre a l&apos;aparellament, no necessàriament qui ha començat la partida.</p>
        </Card>
      )}

      {stats.upsets.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Sorpreses (contra el BARRUF)</CardTitle></CardHeader>
          <ul className="divide-y divide-border">
            {stats.upsets.map((u) => (
              <li key={u.matchId} className="py-2 flex items-baseline justify-between gap-3">
                <Link href={`/campionat/${id}/partida/${u.matchId}`} className="min-w-0 hover:text-accent-ink">
                  <div className="text-sm text-ink truncate">{u.winner} <span className="text-ink-3">({u.winnerRating})</span> va guanyar {u.loser} <span className="text-ink-3">({u.loserRating})</span></div>
                  <div className="text-xs text-ink-3">R{u.round} · {u.score}</div>
                </Link>
                <div className="font-display font-bold tabular-nums whitespace-nowrap">+{u.gap}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {stats.ratingPoints.length >= 3 && (
        <Card>
          <CardHeader><CardTitle>BARRUF i rendiment</CardTitle></CardHeader>
          <ScatterChart points={stats.ratingPoints.map((p) => ({ name: p.name, x: p.rating, y: p.avg }))} />
          <p className="text-xs text-ink-3 mt-2">Cada punt és un jugador: valoració BARRUF (horitzontal) i mitjana de punts (vertical). La línia és la tendència.</p>
        </Card>
      )}

      {withMin.length > 0 && (
        <Card padding={false} id={ANCORES.jugadors} className="scroll-mt-28">
          <div className="p-4 pb-2"><CardTitle>Jugador per jugador</CardTitle></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-ink-3 text-right">
                  <th className="text-left font-medium px-4 py-2">Jugador</th>
                  <th className="font-medium px-2">PJ</th>
                  <th className="font-medium px-2">V-E-D</th>
                  <th className="font-medium px-2">Mitjana</th>
                  <th className="font-medium px-2">Màx</th>
                  <th className="font-medium px-2">Mín</th>
                  <th className="font-medium px-2">±</th>
                  <th className="font-medium px-2">Dif. mitjana</th>
                  <th className="font-medium px-2">Ratxa</th>
                  {stats.hasBingos && <th className="font-medium px-2">Bingos</th>}
                  {stats.hasWords && <th className="font-medium px-4 text-left">Millor jugada</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums text-right">
                {stats.players.map((p) => (
                  <tr key={p.entryId} id={ANCORES.jugador(p.entryId)} className="scroll-mt-28 target:bg-accent-tint">
                    <td className="text-left px-4 py-2 whitespace-nowrap">
                      <Link href={`/campionat/${id}/jugadors/${p.entryId}`} className="text-ink hover:text-accent-ink">{p.name}</Link>
                    </td>
                    <td className="px-2">{p.games}</td>
                    <td className="px-2 whitespace-nowrap">{p.wins}-{p.draws}-{p.losses}</td>
                    <td className="px-2 font-semibold">{nf(p.avg, 1)}</td>
                    <td className="px-2">{p.max}</td>
                    <td className="px-2">{p.min}</td>
                    <td className="px-2 text-ink-3">{nf(p.sd, 0)}</td>
                    <td className={`px-2 ${p.avgSpread >= 0 ? 'text-win' : 'text-loss'}`}>{p.avgSpread > 0 ? '+' : ''}{nf(p.avgSpread, 1)}</td>
                    <td className="px-2">{p.bestStreak}</td>
                    {stats.hasBingos && (
                      <td className="px-2">
                        {p.bingos > 0 ? <a href={`#${ANCORES.bingoJugador(p.entryId)}`} className="hover:text-accent-ink">{p.bingos}</a> : p.bingos}
                      </td>
                    )}
                    {stats.hasWords && (
                      <td className="px-4 text-left whitespace-nowrap">
                        {p.bestWord ? (() => {
                          const idx = stats.words.findIndex((w) => w.entryId === p.entryId && w.word === p.bestWord!.word && w.points === p.bestWord!.points);
                          const cos = <><span className="uppercase font-medium">{p.bestWord.word}</span> <span className="text-ink-3">{p.bestWord.points}</span></>;
                          return idx >= 0 ? <a href={`#${ANCORES.jugada(idx)}`} className="hover:text-accent-ink">{cos}</a> : cos;
                        })() : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-3 p-4 pt-2">
            PJ = partides jugades (sense byes) · ± = desviació típica de la puntuació (regularitat) · Dif. mitjana = diferència amb el rival per partida · Ratxa = victòries seguides més llarga.
          </p>
        </Card>
      )}
    </div>
  );
}
