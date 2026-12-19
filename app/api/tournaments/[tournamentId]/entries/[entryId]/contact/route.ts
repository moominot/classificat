import { NextResponse } from 'next/server';
import { canManageTournament, getViewer } from '@/lib/authz';
import { canContact, contactOfEntry } from '@/lib/meetups';
import { whatsappUrl } from '@/lib/phone';

type Params = { params: Promise<{ tournamentId: string; entryId: string }> };

/**
 * GET — Telèfon i enllaç de WhatsApp d'un jugador.
 *
 * El veu qui gestiona el campionat o el mateix jugador; un altre compte `user`
 * inscrit només si el jugador ha **autoritzat** el contacte. Convidats i
 * dispositius amb «Sóc jo» (sense compte): mai.
 * Mai es torna a cap altra ruta pública.
 */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId, entryId } = await params;
  const viewer = await getViewer(tournamentId);
  if (!viewer.account) return NextResponse.json({ error: 'Cal iniciar sessió' }, { status: 401 });

  const manages = await canManageTournament(viewer.account, tournamentId);

  const contacte = await contactOfEntry(tournamentId, entryId);
  if (contacte === undefined) return NextResponse.json({ error: 'Jugador no trobat' }, { status: 404 });

  const allowed = canContact({
    manages,
    accountRole: viewer.account.role,
    accountHasEntry: viewer.entryId !== null,
    targetShares: contacte.shares,
    isSelf: viewer.entryId === entryId,
  });
  if (!allowed) {
    const error = viewer.account.role === 'user' && viewer.entryId !== null
      ? 'Aquest jugador no ha autoritzat que el contactin'
      : 'No tens permís per fer això';
    return NextResponse.json({ error }, { status: 403 });
  }

  const phone = contacte.phone;
  return NextResponse.json({ phone, whatsapp: whatsappUrl(phone) }, { headers: { 'Cache-Control': 'no-store' } });
}
