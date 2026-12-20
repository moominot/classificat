import { asc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/db';
import { accounts, questionDefinitions } from '@/db/schema';
import Badge from '@/components/ui/Badge';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { canManageTournament, getCurrentAccount, getViewer } from '@/lib/authz';
import GeneraRecuperacio from '@/components/GeneraRecuperacio';
import { canContact, getMeetup, meetupsEnabled, plannedMatchIds } from '@/lib/meetups';
import { whatsappUrl } from '@/lib/phone';
import { BotoWhatsApp, ConsentimentContacte, TelefonAmagat } from '@/components/ContacteTelefon';
import { loadEntrantsWithContact, loadEntryAnswerList, loadEntryMatches, loadEntryWordAnswers, loadLivePhaseIds, loadTags, loadVisibleRoundIds } from '@/lib/db-helpers';
import ExplicacioDesempats from '@/components/ExplicacioDesempats';
import { buildTiebreakerTables } from '@/lib/tiebreaker-tables';
import { loadStandings } from '@/lib/standings-service';
import { resolveTiebreaker } from '@/lib/pairing/tiebreakers';
import { ancoraDesempat, ANCORES } from '@/lib/ancores';

export const dynamic = 'force-dynamic';

/** Etiquetes de les mètriques estructurals; la resta venen de les preguntes. */
const METRIC_LABELS: Record<string, string> = {
  wins: 'Victòries',
  spread: 'Diferència de punts',
  total_score: 'Punts a favor',
  avg_score: 'Mitjana per partida',
};

export default async function JugadorDetallPage({
  params,
}: {
  params: Promise<{ id: string; pid: string }>;
}) {
  const { id, pid } = await params;

  const account = await getCurrentAccount();
  const canManage = account ? await canManageTournament(account, id) : false;
  const viewer = await getViewer(id);

  const [inscrits, tots_tags, questions] = await Promise.all([
    loadEntrantsWithContact(id),
    loadTags(id),
    db
      .select()
      .from(questionDefinitions)
      .where(eq(questionDefinitions.tournamentId, id))
      .orderBy(asc(questionDefinitions.order)),
  ]);

  const jugador = inscrits.find((e) => e.id === pid);
  if (!jugador) notFound();

  const tagMap = new Map(tots_tags.map((t) => [t.id, t.name]));
  const nomPerEntry = new Map(inscrits.map((e) => [e.id, e.displayName]));

  const livePhaseIds = canManage ? [] : await loadLivePhaseIds(id);
  const [vista, partidesReals, paraulesDestacades, visiblesIds, respostes] = await Promise.all([
    loadStandings(id, { canManage }),
    loadEntryMatches(id, pid),
    loadEntryWordAnswers(id, pid, { onlyClosedRounds: !canManage, livePhaseIds }),
    canManage ? null : loadVisibleRoundIds(id, livePhaseIds),
    loadEntryAnswerList(id, pid, { onlyClosedRounds: !canManage, livePhaseIds }),
  ]);

  // Una ronda sense resultats publicats és, per a qui no gestiona, com si no
  // s'hagués jugat encara: el marcador es buida aquí, no al motor d'historial
  // (mateix criteri que a la ronda i a la partida individuals, §8.2/§15.6).
  const partides = partidesReals.map((p) =>
    !canManage && !p.isBye && !visiblesIds?.has(p.roundId)
      ? { ...p, me: { ...p.me, score: null, rank: null, outcome: null }, opponents: p.opponents.map((o) => ({ ...o, score: null, rank: null, outcome: null })) }
      : p
  );

  const myStanding = vista.standings.find((s) => s.entryId === pid);

  // Contacte: l'organització; un altre compte `user` inscrit només si el jugador ho ha autoritzat.
  // Només es calcula SI es pot escriure; el número mai surt del servidor (es demana en prémer).
  const esMeu = viewer.entryId === pid;
  const potEscriure =
    !esMeu &&
    whatsappUrl(jugador.phone) !== null &&
    canContact({
      manages: canManage,
      accountRole: viewer.account?.role ?? null,
      accountHasEntry: viewer.entryId !== null,
      targetShares: jugador.shareContact,
    });
  // Qui gestiona pot generar un enllaç de recuperació si la persona té un compte de jugador.
  const [compteJugador] = canManage
    ? await db.select({ role: accounts.role }).from(accounts).where(eq(accounts.personId, jugador.personId))
    : [];
  const potRecuperar = !!compteJugador && (compteJugador.role === 'user' || account?.role === 'superadmin');
  const veuConsentiment = esMeu && viewer.account !== null && viewer.account.role === 'user';

  // Partides previstes per a la propera trobada (si el mòdul és actiu i està confirmada, o qui gestiona).
  let previstes = new Set<string>();
  if (await meetupsEnabled(id)) {
    const meetup = await getMeetup(id);
    if (meetup && (meetup.status === 'confirmed' || canManage)) previstes = new Set(await plannedMatchIds(meetup.id));
  }

  const etiquetaMetrica = (key: string) =>
    METRIC_LABELS[key] ?? questions.find((q) => q.key === key)?.label ?? resolveTiebreaker(key)?.label ?? key;

  // D'on surten els números d'aquest jugador: una taula per cada desempat de la fase
  // (rivals i punts que hi aporten), amb la visibilitat de qui mira.
  const taulesDesempat = buildTiebreakerTables(vista)
    .filter((t) => t.desglossat)
    .map((t) => ({ ...t, fila: t.rows.find((r) => r.entryId === pid) }))
    .filter((t): t is typeof t & { fila: NonNullable<typeof t.fila> } => !!t.fila && t.fila.terms.length > 0);
  const claus_taules = new Set(taulesDesempat.map((t) => t.key));

  // Llistes: les jugades (paraula + punts) de cada pregunta i els bingos de cada partida.
  const partidaPerId = new Map(partides.map((p) => [p.matchId, p]));
  const rival = (matchId: string) =>
    partidaPerId.get(matchId)?.opponents.map((o) => nomPerEntry.get(o.entryId) ?? '?').join(', ') ?? '';
  const llistesJugades = [...new Set(respostes.filter((r) => r.type === 'wordvalue' && r.text).map((r) => r.key))].map((key) => {
    const items = respostes
      .filter((r) => r.key === key && r.text)
      .sort((x, y) => (y.value ?? 0) - (x.value ?? 0) || x.roundNumber - y.roundNumber);
    return { key, label: respostes.find((r) => r.key === key)!.label, items };
  });
  const bingosPartides = respostes.filter((r) => r.key === 'bingos' && r.value !== null);
  const totalBingos = bingosPartides.reduce((sum, r) => sum + (r.value ?? 0), 0);

  // Cada valor destacat és ell mateix l'enllaç a la taula o llista d'on surt, dins d'aquesta fitxa.
  const hrefMetrica = (key: string): string | undefined => {
    if (claus_taules.has(key)) return `#${ancoraDesempat(key)}`;
    if (key === 'bingos' && totalBingos > 0) return `#${ANCORES.bingos}`;
    if (llistesJugades.some((l) => l.key === key)) return `#${ANCORES.jugades(key)}`;
    return `#${ANCORES.partidesJugades}`; // la resta de mètriques surten de les partides
  };

  const metriques = myStanding
    ? Object.entries(myStanding.metrics).filter(([key]) => key !== 'wins')
    : [];

  const pendents = partides.filter((p) => !p.isBye && p.me.rank === null);
  const historial = partides.filter((p) => p.isBye || p.me.rank !== null);
  const jugades = partides.filter((p) => !p.isBye && p.me.rank !== null);
  const millorPartida = [...jugades].sort((a, b) => (b.me.score ?? 0) - (a.me.score ?? 0))[0];

  const fila = (partida: (typeof partides)[number]) => {
              const outcome = partida.me.outcome;
              const outcomeColor = partida.isBye
                ? 'gray'
                : outcome === 'win'
                  ? 'green'
                  : outcome === 'loss'
                    ? 'red'
                    : outcome === 'draw'
                      ? 'blue'
                      : 'gray';
              const outcomeLabel = partida.isBye
                ? 'Bye'
                : outcome === 'win'
                  ? 'V'
                  : outcome === 'loss'
                    ? 'D'
                    : outcome === 'draw'
                      ? 'E'
                      : '—';

              return (
                <li key={partida.matchId} className={previstes.has(partida.matchId) ? 'border-l-4 border-accent' : undefined}>
                  <div className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2 transition-colors group">
                    <div className="w-8 h-8 rounded-lg bg-surface-2 flex items-center justify-center text-xs font-display font-bold text-ink-2 flex-shrink-0 tabular-nums">
                      {partida.roundNumber}
                    </div>

                    <div className="flex-1 min-w-0">
                      {partida.isBye ? (
                        <span className="text-sm text-ink-3 italic">Bye</span>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          {partida.opponents.map((opponent) => (
                            <Link
                              key={opponent.entryId}
                              href={`/campionat/${id}/jugadors/${opponent.entryId}`}
                              className="text-sm font-medium text-ink-2 hover:text-accent-ink transition-colors"
                            >
                              {nomPerEntry.get(opponent.entryId) ?? '?'}
                            </Link>
                          ))}
                        </div>
                      )}
                      {previstes.has(partida.matchId) && (
                        <div className="mt-1"><Badge color="blue">Prevista a la trobada</Badge></div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 flex-shrink-0">
                      {!partida.isBye && partida.me.score !== null && (
                        <span className="tabular-nums text-sm text-ink font-semibold">
                          {partida.me.score}
                          {partida.opponents.length === 1 && ` – ${partida.opponents[0].score ?? '—'}`}
                        </span>
                      )}
                      <Badge color={outcomeColor as 'green' | 'red' | 'blue' | 'gray'}>{outcomeLabel}</Badge>
                    </div>

                    <Link
                      href={`/campionat/${id}/partida/${partida.matchId}`}
                      aria-label="Veure la partida"
                      className="flex-shrink-0"
                    >
                      <svg
                        className="w-4 h-4 text-ink-3 group-hover:text-ink-3"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  </div>
                </li>
              );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm text-ink-3">
        <Link href={`/campionat/${id}/jugadors`} className="hover:text-accent-ink">
          Jugadors
        </Link>
        <span>/</span>
        <span className="text-ink">{jugador.displayName}</span>
      </div>

      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-accent-tint flex items-center justify-center text-accent-ink text-2xl font-display font-bold flex-shrink-0">
          {jugador.displayName[0]?.toUpperCase()}
        </div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-2xl font-bold text-ink">{jugador.displayName}</h2>
            {jugador.tagIds.map((tid) => (
              <Badge key={tid} color="gray">{tagMap.get(tid) ?? '?'}</Badge>
            ))}
            {jugador.rating != null && <Badge color="blue">BARRUF {jugador.rating}</Badge>}
            {!jugador.isActive && <Badge color="gray">Inactiu</Badge>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-3 mt-1.5">
            {myStanding && myStanding.gamesPlayed > 0 && (
              <span className="tabular-nums">
                Posició {myStanding.rank} · {formatNumber(myStanding.points)} punt
                {myStanding.points !== 1 ? 's' : ''}
              </span>
            )}
            {jugador.club && <span>{jugador.club}</span>}
            {/* El contacte només per a qui gestiona la competició (§14.4) */}
            {canManage && jugador.phone && <TelefonAmagat tournamentId={id} entryId={pid} />}
          </div>
          {potEscriure && (
            <div className="mt-3">
              <BotoWhatsApp tournamentId={id} entryId={pid} nom={jugador.displayName} />
            </div>
          )}
        </div>
      </div>

      {veuConsentiment && <ConsentimentContacte />}
      {potRecuperar && <GeneraRecuperacio personId={jugador.personId} tournamentId={id} entryId={pid} nom={jugador.displayName} />}

      {myStanding && myStanding.gamesPlayed > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Partides" value={myStanding.gamesPlayed.toString()} href={`#${ANCORES.partidesJugades}`} />
          <StatCard label="Victòries" value={myStanding.wins.toString()} color="green" href={`#${ANCORES.partidesJugades}`} />
          <StatCard label="Derrotes" value={myStanding.losses.toString()} color="red" href={`#${ANCORES.partidesJugades}`} />
          {/*
            Les mètriques no són una llista fixa: surten de la configuració de
            les preguntes (docs/pla-rols.md §12.1 i §15.3).
          */}
          {metriques.map(([key, value]) => (
            <StatCard
              key={key}
              label={etiquetaMetrica(key)}
              value={key === 'spread' && value > 0 ? `+${formatNumber(value)}` : formatNumber(value)}
              sublabel={paraulesDestacades.get(key)}
              href={hrefMetrica(key)}
              color={key === 'spread' ? (value > 0 ? 'green' : value < 0 ? 'red' : 'gray') : 'gray'}
            />
          ))}
        </div>
      )}

      {millorPartida && (
        <a href={`#${ANCORES.partidesJugades}`} className="block">
        <Card className="transition-colors hover:border-accent">
          <CardHeader>
            <CardTitle>Millor partida</CardTitle>
          </CardHeader>
          <div className="bg-win-tint rounded-lg p-3">
            <p className="font-display text-2xl font-bold text-win tabular-nums">{millorPartida.me.score}</p>
            <p className="text-xs text-win mt-0.5">
              {millorPartida.opponents.length > 0 && (
                <>vs {millorPartida.opponents.map((o) => nomPerEntry.get(o.entryId) ?? '?').join(', ')} · </>
              )}
              Ronda {millorPartida.roundNumber}
            </p>
          </div>
        </Card>
        </a>
      )}

      {llistesJugades.map((l) => (
        <Card key={l.key} id={ANCORES.jugades(l.key)} padding={false} className="scroll-mt-28 overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="font-semibold text-sm text-ink">
              {l.label}
              <span className="text-ink-3 font-normal ml-2">({l.items.length})</span>
            </h3>
          </div>
          <ol className="divide-y divide-border">
            {l.items.map((r, i) => (
              <li key={`${r.matchId}-${i}`} id={`${ANCORES.jugades(l.key)}-${i}`} className="scroll-mt-28 target:bg-accent-tint">
                <Link href={`/campionat/${id}/partida/${r.matchId}`} className="px-4 py-2.5 flex items-center gap-3 hover:bg-surface-2 transition-colors">
                  <span className="w-5 text-xs text-ink-3 tabular-nums">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-semibold uppercase tracking-wide text-ink">{r.text}</span>
                    <span className="block text-xs text-ink-3">Ronda {r.roundNumber}{rival(r.matchId) && ` · vs ${rival(r.matchId)}`}</span>
                  </span>
                  <span className="font-display font-bold tabular-nums">{r.value ?? '—'}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      ))}

      {totalBingos > 0 && (
        <Card id={ANCORES.bingos} padding={false} className="scroll-mt-28 overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="font-semibold text-sm text-ink">
              Bingos de cada partida
              <span className="text-ink-3 font-normal ml-2">({totalBingos} en total)</span>
            </h3>
          </div>
          <ul className="divide-y divide-border">
            {bingosPartides.map((r) => (
              <li key={r.matchId} id={`${ANCORES.bingos}-${r.matchId}`} className="scroll-mt-28 target:bg-accent-tint">
                <Link href={`/campionat/${id}/partida/${r.matchId}`} className="px-4 py-2.5 flex items-center gap-3 hover:bg-surface-2 transition-colors">
                  <span className="w-12 text-xs text-ink-3 tabular-nums whitespace-nowrap">R{r.roundNumber}</span>
                  <span className="flex-1 min-w-0 text-sm text-ink">{rival(r.matchId) ? `vs ${rival(r.matchId)}` : 'Partida'}</span>
                  <span className="font-display font-bold tabular-nums">{r.value}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {taulesDesempat.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display font-bold text-ink">D&apos;on surten els números</h2>
            <p className="text-sm text-ink-3">Una taula per cada desempat de la classificació, amb el que hi aporta cada partida.</p>
          </div>
          {taulesDesempat.map((t) => (
            <Card key={t.key} id={ancoraDesempat(t.key)} padding={false} className="scroll-mt-28 overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-baseline justify-between gap-3">
                <h3 className="font-semibold text-sm text-ink">{t.label}</h3>
                <span className="font-display text-xl font-bold text-ink tabular-nums">
                  {t.key === 'spread' && t.fila.value > 0 ? `+${formatNumber(t.fila.value)}` : formatNumber(t.fila.value)}
                </span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-ink-3 border-b border-border">
                    <th className="px-4 py-2 font-semibold">Partida</th>
                    <th className="px-2 py-2 font-semibold">Res.</th>
                    <th className="px-4 py-2 font-semibold text-right">{t.key === 'spread' ? 'Dif.' : t.key.includes('buchholz') || t.key === 'berger' ? 'Punts' : 'Valor'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {t.fila.terms.map((x, k) => (
                    <tr key={k} className={x.counted ? '' : 'line-through opacity-60'}>
                      <td className="px-4 py-2">
                        {x.entryId ? (
                          <Link href={`/campionat/${id}/jugadors/${x.entryId}`} className="text-ink hover:text-accent-ink">{x.label}</Link>
                        ) : (
                          <span className="text-ink-2">{x.label || '—'}</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-ink-3">{x.note ?? ''}</td>
                      <td className="px-4 py-2 text-right text-ink">{t.key === 'spread' && x.value > 0 ? `+${formatNumber(x.value)}` : formatNumber(x.value)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border font-semibold text-ink">
                    <td className="px-4 py-2" colSpan={2}>{t.combine === 'avg' ? 'Mitjana' : 'Total'}</td>
                    <td className="px-4 py-2 text-right">{t.key === 'spread' && t.fila.value > 0 ? `+${formatNumber(t.fila.value)}` : formatNumber(t.fila.value)}</td>
                  </tr>
                </tfoot>
              </table>
              <div className="px-4 py-2 border-t border-border">
                <ExplicacioDesempats desempats={[{ key: t.key, label: t.label, description: t.description }]} />
              </div>
            </Card>
          ))}
        </section>
      )}

      {pendents.length > 0 && (
        <Card id={ANCORES.partidesPendents} padding={false} className="overflow-hidden scroll-mt-28">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="font-semibold text-sm text-ink">
              Partides pendents
              <span className="text-ink-3 font-normal ml-2">({pendents.length})</span>
            </h3>
          </div>
          <ul className="divide-y divide-border">
            {pendents.map(fila)}
          </ul>
        </Card>
      )}

      <Card id={ANCORES.partidesJugades} padding={false} className="scroll-mt-28">
        <div className="px-4 py-3 border-b border-border">
          <h3 className="font-semibold text-sm text-ink">
            Partides jugades
            <span className="text-ink-3 font-normal ml-2">({historial.length})</span>
          </h3>
        </div>

        {historial.length === 0 ? (
          <p className="text-sm text-ink-3 text-center py-10">Cap partida jugada encara.</p>
        ) : (
          <ul className="divide-y divide-border">
            {historial.map(fila)}
          </ul>
        )}
      </Card>
    </div>
  );
}

/** Els punts i l'spread poden tenir decimals (§12.10 i §12.11): sense soroll. */
function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toString() : value.toFixed(1);
}

function StatCard({
  label,
  value,
  sublabel,
  color = 'gray',
  href,
}: {
  /** Si hi és, tota la targeta és l'enllaç a la taula o llista d'on surt el valor. */
  href?: string;
  label: string;
  value: string;
  /** La paraula d'una pregunta "paraula + valor" (p.ex. la millor jugada). */
  sublabel?: string;
  color?: 'gray' | 'green' | 'red' | 'blue';
}) {
  const colorClass = {
    gray: 'text-ink',
    green: 'text-win',
    red: 'text-loss',
    blue: 'text-accent-ink',
  }[color];

  const cos = (
    <>
      <p className="text-[11px] font-semibold text-ink-3 uppercase tracking-wide mb-1">{label}</p>
      <p className={`font-display text-xl font-bold tabular-nums ${colorClass}`}>{value}</p>
      {sublabel && <p className="text-xs text-ink-3 mt-0.5 truncate">{sublabel}</p>}
    </>
  );
  const base = 'block bg-surface border border-border rounded-xl p-3 text-center';
  return href ? (
    <a href={href} className={`${base} transition-colors hover:border-accent`}>{cos}</a>
  ) : (
    <div className={base}>{cos}</div>
  );
}
