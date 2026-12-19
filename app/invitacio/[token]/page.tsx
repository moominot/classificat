import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { invitations, people } from '@/db/schema';
import { Card } from '@/components/ui/Card';
import AcceptaInvitacio from './AcceptaInvitacio';

export const dynamic = 'force-dynamic';

/** Pàgina pública per crear el compte amb un enllaç d'invitació (d'un sol ús). */
export default async function InvitacioPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [row] = await db
    .select({ acceptedAt: invitations.acceptedAt, expiresAt: invitations.expiresAt, displayName: people.displayName })
    .from(invitations)
    .innerJoin(people, eq(people.id, invitations.personId))
    .where(eq(invitations.token, token));

  const motiu = !row ? 'No hem trobat aquesta invitació.'
    : row.acceptedAt ? 'Aquesta invitació ja s’ha fet servir.'
    : row.expiresAt && row.expiresAt.getTime() < Date.now() ? 'Aquesta invitació ha caducat.'
    : null;

  return (
    <div className="max-w-md mx-auto space-y-5">
      <h1 className="font-display text-xl font-bold text-ink">Crea el teu compte</h1>
      {motiu || !row ? (
        <Card className="space-y-2">
          <p className="text-sm text-ink-2">{motiu}</p>
          <p className="text-sm text-ink-3">Demana a l’organització un enllaç nou.</p>
          <Link href="/login" className="text-sm font-semibold text-accent-ink hover:underline">Ja tinc compte: entra</Link>
        </Card>
      ) : (
        <AcceptaInvitacio token={token} nom={row.displayName} />
      )}
    </div>
  );
}
