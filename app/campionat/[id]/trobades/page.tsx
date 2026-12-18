import { notFound } from 'next/navigation';
import { db } from '@/db';
import { tournaments } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { canManageTournament, getCurrentAccount } from '@/lib/authz';
import { buildView, getMeetup, loadMatches, plannedMatchIds } from '@/lib/meetups';
import TrobadesAdmin from './TrobadesAdmin';

export const dynamic = 'force-dynamic';

export default async function TrobadesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [t] = await db.select({ on: tournaments.meetupsEnabled }).from(tournaments).where(eq(tournaments.id, id));
  if (!t?.on) notFound();

  const account = await getCurrentAccount();
  // La vista dels jugadors arriba a la fase 4.
  if (!account || !(await canManageTournament(account, id))) notFound();

  const meetup = await getMeetup(id);
  const [view, tots, previstes] = await Promise.all([
    meetup ? buildView(id, meetup) : null,
    loadMatches(id),
    meetup ? plannedMatchIds(meetup.id) : [],
  ]);

  return <TrobadesAdmin tournamentId={id} view={view} partides={tots} previstes={previstes} />;
}
