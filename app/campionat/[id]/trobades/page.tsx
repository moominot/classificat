import { notFound } from 'next/navigation';
import { db } from '@/db';
import { tournaments } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { canManageTournament, getCurrentAccount, getViewer } from '@/lib/authz';
import { buildView, contactableEntryIds, getMeetup, loadMatches, plannedMatchIds } from '@/lib/meetups';
import EmptyState from '@/components/ui/EmptyState';
import TrobadesAdmin from './TrobadesAdmin';
import TrobadesJugador from './TrobadesJugador';

export const dynamic = 'force-dynamic';

export default async function TrobadesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [t] = await db.select({ on: tournaments.meetupsEnabled }).from(tournaments).where(eq(tournaments.id, id));
  if (!t?.on) notFound();

  const account = await getCurrentAccount();
  const manages = account ? await canManageTournament(account, id) : false;

  const meetup = await getMeetup(id);
  if (!manages) {
    // Jugadors: només la trobada confirmada; sense compte també (la identitat és per dispositiu).
    if (!meetup || meetup.status !== 'confirmed') {
      return <EmptyState title="Cap trobada convocada" description="Quan l’organització en convoqui una, la veuràs aquí." />;
    }
    // Partides pendents del jugador (no només les previstes per a la trobada).
    const viewer = await getViewer(id);
    const pendents = viewer.entryId
      ? (await loadMatches(id)).filter((m) => !m.played && m.players.some((p) => p.entryId === viewer.entryId))
      : [];
    // Rivals a qui es pot escriure: només amb compte `user` inscrit i si ells ho han autoritzat.
    const potContactar = viewer.account?.role === 'user' && viewer.entryId !== null;
    const contactables = potContactar
      ? [...(await contactableEntryIds(id, [...new Set(pendents.flatMap((m) => m.players.map((p) => p.entryId)))]))]
      : [];
    return <TrobadesJugador tournamentId={id} view={await buildView(id, meetup)} pendents={pendents} contactables={contactables} />;
  }
  const [view, tots, previstes] = await Promise.all([
    meetup ? buildView(id, meetup) : null,
    loadMatches(id),
    meetup ? plannedMatchIds(meetup.id) : [],
  ]);

  return <TrobadesAdmin tournamentId={id} view={view} partides={tots} previstes={previstes} />;
}
