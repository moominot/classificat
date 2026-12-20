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
import { loadEntrantsWithContact, loadEntryMatches, loadEntryWordAnswers, loadLivePhaseIds, loadTags, loadVisibleRoundIds } from '@/lib/db-helpers';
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
  const [vista, partidesReals, paraulesDestacades, visiblesIds] = await Promise.all([
    loadStandings(id, { canManage }),
    loadEntryMatches(id, pid),
    loadEntryWordAnswers(id, pid, { onlyClosedRounds: !canManage, livePhaseIds }),
    canManage ? null : loadVisibleRoundIds(id, livePhaseIds),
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

  // Cada valor destacat porta a la taula o llista d'on surt: els desempats a la seva
  // taula (fila d'aquest jugador) i els bingos a la llista de bingos per jugador.
  const desempatsFase = new Set(vista.tiebreakerKeys ?? []);
  const hrefMetrica = (key: string, value: number): string | undefined => {
    if (desempatsFase.has(key) && resolveTiebreaker(key)?.compute && key !== 'wins') {
      return `/campionat/${id}/classificacio?t=desempats#${ancoraDesempat(key, pid)}`;
    }
    if (key === 'bingos' && value > 0) return `/campionat/${id}/estadistiques#${ANCORES.bingoJugador(pid)}`;
    return undefined;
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
          <StatCard label="Partides" value={myStanding.gamesPlayed.toString()} />
          <StatCard label="Victòries" value={myStanding.wins.toString()} color="green" />
          <StatCard label="Derrotes" value={myStanding.losses.toString()} color="red" />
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
              href={hrefMetrica(key, value)}
              color={key === 'spread' ? (value > 0 ? 'green' : value < 0 ? 'red' : 'gray') : 'gray'}
            />
          ))}
        </div>
      )}

      {millorPartida && (
        <Card>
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
      )}

      {pendents.length > 0 && (
        <Card padding={false} className="overflow-hidden">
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

      <Card padding={false}>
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
