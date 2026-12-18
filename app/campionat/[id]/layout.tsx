import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { tournaments } from '@/db/schema';
import { getMeetup } from '@/lib/meetups';
import { canManageTournament, getCurrentAccount, getViewer } from '@/lib/authz';
import { ViewerProvider } from '@/components/ViewerContext';
import { SetHeaderTitle } from '@/components/HeaderTitleContext';
import NavTabs from './NavTabs';
import ConfigSidebar from './ConfigSidebar';
import AutoRefresh from './AutoRefresh';
import PresenciaModal from './PresenciaModal';

/**
 * Cada campionat s'ha de sentir com una aplicació pròpia: el nom del
 * campionat és el títol principal, i tota la navegació hi viu a sota —
 * no repartida entre una capçalera genèrica, un fil d'Ariadna i les
 * pestanyes. Al mòbil tot va en una barra de pestanyes que llisca; a
 * l'escriptori, el que és "configuració" (Grups, Fases, Preguntes, BARRUF)
 * passa a un panell lateral i només queda a dalt el contingut que es
 * consulta sovint (Jugadors, Rondes, Classificació).
 */
export default async function CampionatLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!tournament) notFound();

  const account = await getCurrentAccount();
  const canManage = account ? await canManageTournament(account, id) : false;
  const viewer = await getViewer(id);
  // «Trobades»: l'organització sempre (si el mòdul és actiu); els jugadors només amb una trobada confirmada.
  const veuTrobades = tournament.meetupsEnabled && (canManage || (await getMeetup(id))?.status === 'confirmed');

  return (
    <ViewerProvider
      viewer={{
        role: account?.role ?? null,
        canManage,
        displayName: account?.displayName ?? null,
        entryId: viewer.entryId,
      }}
    >
      <div data-accent={tournament.accent ?? undefined}>
      {tournament.accent && (
        // Fons pàlid del color del tema, per sota del cartell.
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-20" style={{ background: 'var(--color-page)' }} />
      )}
      {(tournament.backgroundUrl ?? tournament.posterUrl) && (
        // La imatge de fons (o, si no n'hi ha, el cartell), molt atenuada, darrere de tot el contingut.
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 -z-10 bg-center bg-no-repeat bg-cover opacity-[0.06]"
          style={{ backgroundImage: `url(${JSON.stringify(tournament.backgroundUrl ?? tournament.posterUrl)})` }}
        />
      )}
      <SetHeaderTitle name={tournament.name} id={id} shortPath={tournament.shortPath} />
      {canManage ? <AutoRefresh tournamentId={id} /> : viewer.entryId ? <PresenciaModal tournamentId={id} /> : null}
      <div className="lg:flex lg:gap-6 lg:items-start">
        {canManage && <ConfigSidebar id={id} />}
        <div className="flex-1 min-w-0 space-y-5">
          <NavTabs id={id} acabat={tournament.status === 'finished'} trobades={veuTrobades} />
          {children}
          {!canManage && (
            // Sempre a mà per a qui no té compte: el manual de jugadors és públic.
            <p className="pt-2 text-center text-xs text-ink-3">
              <a href="/manual-jugador" className="hover:text-accent-ink hover:underline">Com funciona?</a>
            </p>
          )}
        </div>
      </div>
      </div>
    </ViewerProvider>
  );
}
