import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { phases, rounds, tournaments } from '@/db/schema';
import Badge from '@/components/ui/Badge';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { canManageTournament, getCurrentAccount, getViewer } from '@/lib/authz';
import { loadPresence, roundAwaitingPresence } from '@/lib/presence';
import { loadEntrants, loadTags } from '@/lib/db-helpers';
import { loadStandings } from '@/lib/standings-service';
import { resolveTiebreaker } from '@/lib/pairing/tiebreakers';
import { findViewerRequest, inscripcionsObertes, loadPendingRequests, toSollicitud } from '@/lib/registrations';
import ExplicacioDesempats from '@/components/ExplicacioDesempats';
import PresenciaJugador from './PresenciaJugador';
import ConfirmacionsRonda from './ConfirmacionsRonda';
import InscripcioJugador from './InscripcioJugador';
import InfoCampionat from './InfoCampionat';
import SollicitudsCompte, { type SolicitudCompte } from './SollicitudsCompte';
import { llistaSolicituds } from '@/lib/account-requests';
import SollicitudsInscripcio from './SollicitudsInscripcio';
import type { PhaseConfig } from '@/lib/pairing/types';

export const dynamic = 'force-dynamic';

const STATUS_BADGE: Record<string, { label: string; color: 'gray' | 'green' | 'blue' }> = {
  draft: { label: 'Esborrany', color: 'gray' },
  registration: { label: 'Inscripcions obertes', color: 'blue' },
  active: { label: 'En curs', color: 'green' },
  finished: { label: 'Finalitzat', color: 'blue' },
};

const METHOD_LABELS: Record<string, string> = {
  swiss_fide: 'Suís FIDE',
  swiss: 'Suís',
  round_robin: 'Round Robin',
  king_of_the_hill: 'Rei del turó',
  manual: 'Manual / CSV',
};

/**
 * Inici públic del campionat (docs/pla-rols.md §15.1): qui no gestiona la
 * competició ha de poder entendre-la d'un cop d'ull sense haver d'anar a
 * Fases ni Classificació — el resum dels criteris i el top de la
 * classificació viuen aquí, en lectura.
 */
export default async function CampionatInici({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!tournament) notFound();

  const account = await getCurrentAccount();
  const canManage = account ? await canManageTournament(account, id) : false;

  const [totesFases, totesRondes, totesEtiquetes, jugadors, vista] = await Promise.all([
    db.select().from(phases).where(eq(phases.tournamentId, id)).orderBy(asc(phases.order)),
    db.select().from(rounds).where(eq(rounds.tournamentId, id)).orderBy(asc(rounds.number)),
    loadTags(id),
    loadEntrants(id),
    loadStandings(id, { canManage }),
  ]);
  const tagNameById = new Map(totesEtiquetes.map((t) => [t.id, t.name]));

  // La ronda que el director acaba de crear: en esborrany i sense aparellaments.
  // És el moment de preguntar als jugadors si hi seran.
  const viewer = await getViewer(id);
  const rondaPerConfirmar = await roundAwaitingPresence(id);
  const presencia = rondaPerConfirmar !== null ? await loadPresence(id, rondaPerConfirmar) : new Map();
  const jugadorsActius = jugadors.filter((j) => j.isActive).map((j) => ({ id: j.id, name: j.displayName }));
  // També per a qui gestiona: un admin pot ser jugador (tria «Sóc jo» i confirma la ronda).
  const mostraPresencia = jugadorsActius.length > 0;

  // Inscripcions obertes: el jugador s'hi apunta des d'aquí i veu qui hi ha.
  // Qui gestiona la competició hi valida les sol·licituds, encara que ja les
  // hagi tancades.
  const obertes = inscripcionsObertes(tournament);
  const pendents = obertes || canManage ? await loadPendingRequests(id) : [];
  const sollicitud = obertes && !canManage && !viewer.entryId ? await findViewerRequest(id, viewer) : null;

  // L'explicació dels desempats que fan servir les fases. Amb una sola fase
  // es mostra en l'ordre en què s'apliquen; amb diverses, cada un un cop.
  const desempatsUsats = [
    ...new Map(
      totesFases
        .flatMap((f) => f.tiebreakers)
        .map((key) => resolveTiebreaker(key))
        .filter((def) => def !== null)
        .map((def) => [def.key, { key: def.key, label: def.label, description: def.description }])
    ).values(),
  ];

  const statusBadge = STATUS_BADGE[tournament.status] ?? STATUS_BADGE.draft;
  const rondesTancades = totesRondes.filter((r) => r.status === 'closed').length;
  const top = vista.standings.slice(0, 8);

  return (
    <div className="space-y-5">
      {canManage && (
        <SollicitudsInscripcio tournamentId={id} sollicituds={pendents.map(toSollicitud)} />
      )}
      {canManage && <SollicitudsCompte tournamentId={id} solicituds={(await llistaSolicituds(id)) as SolicitudCompte[]} />}

      {obertes && !canManage ? (
        <InscripcioJugador
          tournamentId={id}
          jugadors={jugadorsActius}
          entryId={viewer.entryId}
          compte={viewer.account?.displayName ?? null}
          sollicitud={
            sollicitud && sollicitud.status !== 'accepted'
              ? { displayName: sollicitud.displayName, status: sollicitud.status }
              : null
          }
        />
      ) : mostraPresencia && (
        <PresenciaJugador
          tournamentId={id}
          jugadors={jugadorsActius}
          entryId={viewer.entryId}
          roundNumber={rondaPerConfirmar}
          estat={viewer.entryId ? (presencia.get(viewer.entryId)?.status ?? 'pending') : 'pending'}
        />
      )}

      {canManage && rondaPerConfirmar !== null && (
        <ConfirmacionsRonda
          tournamentId={id}
          roundNumber={rondaPerConfirmar}
          roundHref={`/campionat/${id}/rondes/${totesRondes.find((r) => r.number === rondaPerConfirmar)?.id ?? ''}`}
          jugadors={jugadorsActius.map((j) => ({ ...j, status: presencia.get(j.id)?.status ?? 'pending' }))}
        />
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <Badge color={statusBadge.color}>{statusBadge.label}</Badge>
        <span className="text-sm text-ink-3">
          {jugadors.length} jugador{jugadors.length !== 1 ? 's' : ''}
          {totesEtiquetes.length > 0 && ` · ${totesEtiquetes.length} etiquetes`}
          {totesRondes.length > 0 && ` · ${rondesTancades}/${totesRondes.length} rondes tancades`}
        </span>
      </div>

      {tournament.posterUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={tournament.posterUrl}
          alt={`Cartell: ${tournament.name}`}
          className="mx-auto max-h-[70vh] w-auto max-w-full rounded-2xl border border-border shadow-sm"
        />
      )}

      <InfoCampionat
        location={tournament.location}
        startDate={tournament.startDate}
        endDate={tournament.endDate}
        info={tournament.info}
      />

      {obertes && (
        <Card padding={false}>
          <div className="px-4 pt-3.5 pb-2">
            <CardTitle>Inscrits ({jugadorsActius.length})</CardTitle>
          </div>
          {jugadorsActius.length === 0 && pendents.length === 0 ? (
            <p className="text-sm text-ink-3 text-center py-6">Encara no s&apos;hi ha inscrit ningú.</p>
          ) : (
            <ul className="divide-y divide-border">
              {[...jugadorsActius]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((j) => (
                  <li key={j.id} className="px-4 py-2 text-sm text-ink">{j.name}</li>
                ))}
              {pendents.map((p) => (
                <li key={p.id} className="px-4 py-2 text-sm text-ink-3 flex items-center gap-2">
                  <span className="flex-1 truncate">{p.displayName}</span>
                  <Badge color="gray">Pendent</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <AccesCard href={`/campionat/${id}/jugadors`} label="Jugadors" value={jugadors.length.toString()} />
        <AccesCard href={`/campionat/${id}/rondes`} label="Rondes" value={totesRondes.length.toString()} />
        <AccesCard
          href={`/campionat/${id}/classificacio`}
          label="Classificació"
          value={vista.visible ? `${vista.standings.length} classificats` : 'No publicada'}
        />
      </div>

      <Card>
        <CardHeader><CardTitle>Criteris d&apos;aparellament</CardTitle></CardHeader>
        {totesFases.length === 0 ? (
          <p className="text-sm text-ink-3">
            Encara no hi ha fases configurades.
            {canManage && (
              <>
                {' '}
                <Link href={`/campionat/${id}/fases`} className="text-accent-ink underline font-medium">
                  Configura-les
                </Link>
                .
              </>
            )}
          </p>
        ) : (
          <div className="space-y-3">
            {totesFases.map((fase) => (
              <div key={fase.id} className="border border-border rounded-lg p-3">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-semibold text-sm text-ink">{fase.name}</span>
                  <Badge color="gray">{METHOD_LABELS[fase.method] ?? fase.method}</Badge>
                  <span className="text-xs text-ink-3">
                    Rondes {fase.startRound}–{fase.endRound}
                  </span>
                </div>
                <p className="text-xs text-ink-3">{describeScope(fase.config, tagNameById)}</p>
                {fase.tiebreakers.length > 0 && (
                  <p className="text-xs text-ink-3 mt-1 leading-relaxed">
                    Desempats: {fase.tiebreakers.map((t) => resolveTiebreaker(t)?.label ?? t).join(' → ')}
                  </p>
                )}
              </div>
            ))}
            <ExplicacioDesempats desempats={desempatsUsats} ordenats={totesFases.length === 1} />
          </div>
        )}
      </Card>

      <Card padding={false}>
        <div className="px-4 pt-3.5 pb-2 flex items-center justify-between">
          <CardTitle>Classificació</CardTitle>
          <Link href={`/campionat/${id}/classificacio`} className="text-xs text-accent-ink font-medium hover:underline">
            Veure-la completa →
          </Link>
        </div>
        {!vista.visible ? (
          <p className="text-sm text-ink-3 text-center py-8">La classificació encara no està publicada.</p>
        ) : top.length === 0 ? (
          <p className="text-sm text-ink-3 text-center py-8">Encara no hi ha resultats.</p>
        ) : (
          <ul className="divide-y divide-border">
            {top.map((s) => (
              <li key={s.entryId} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-6 text-center font-display font-bold text-ink-2 tabular-nums text-sm">
                  {s.rank}
                </span>
                <Link
                  href={`/campionat/${id}/jugadors/${s.entryId}`}
                  className="flex-1 text-sm font-medium text-ink hover:text-accent-ink transition-colors truncate"
                >
                  {s.displayName}
                </Link>
                <span className="font-display font-bold text-ink tabular-nums text-sm">
                  {formatNumber(s.points)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function describeScope(config: PhaseConfig, tagNameById: Map<string, string>): string {
  const noms = (ids: string[]) => ids.map((id) => tagNameById.get(id) ?? '?').join(', ');

  if (config.method === 'round_robin' && config.randomDraw) {
    const on = config.scope === 'intra_tag' ? ` dins de cada grup (${noms(config.tagIds)})` : ' entre tots';
    const voltes = config.doubleRound ? ', anada i tornada' : '';
    const partir = config.splitGroups
      ? ' Guanya qui suma més punts a les partides contra el mateix rival; els guanyadors passen a la meitat de dalt.'
      : '';
    return `Rival per sorteig${on}${voltes}.${partir}`;
  }
  if (config.method === 'round_robin') {
    const volta = config.doubleRound
      ? config.consecutiveLegs
        ? ' amb anada i tornada (les dues partides contra el mateix rival, seguides)'
        : ' a doble volta'
      : '';
    if (config.scope === 'intra_tag') return `Round Robin${volta}, intra-etiqueta (${noms(config.tagIds)}).`;
    if (config.scope === 'inter_tag') return `Round Robin${volta}, interetiquetes (${noms(config.tagIds)}).`;
    return `Round Robin${volta}, tots contra tots.`;
  }
  if (config.method === 'swiss_fide') {
    if (config.scope === 'intra_tag') return `Sistema suís FIDE, independent per etiqueta (${noms(config.tagIds)}).`;
    return 'Sistema suís FIDE, global.';
  }
  if (config.method === 'swiss') {
    if (config.scope === 'intra_tag') return `Sistema suís, independent per etiqueta (${noms(config.tagIds)}).`;
    return 'Sistema suís.';
  }
  if (config.method === 'king_of_the_hill') {
    const top = config.topN ? `limitat als ${config.topN} millors` : 'amb tots els jugadors';
    if (config.scope === 'intra_tag') return `Rei del turó, ${top}, independent per etiqueta (${noms(config.tagIds)}).`;
    return `Rei del turó, ${top}.`;
  }
  return 'Aparellaments manuals o importats per CSV.';
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toString() : value.toFixed(1);
}

function AccesCard({ href, label, value }: { href: string; label: string; value: string }) {
  return (
    <Link
      href={href}
      className="block bg-surface border border-border rounded-xl p-3.5 hover:border-accent hover:shadow-sm transition-all"
    >
      <p className="text-[11px] font-semibold text-ink-3 uppercase tracking-wide mb-1">{label}</p>
      <p className="font-display text-lg font-bold text-ink truncate">{value}</p>
    </Link>
  );
}
