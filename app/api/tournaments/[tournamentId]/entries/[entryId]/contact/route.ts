import { NextResponse } from 'next/server';
import { canManageTournament, getViewer } from '@/lib/authz';
import { canSeePhone, phoneOfEntry } from '@/lib/meetups';
import { whatsappUrl } from '@/lib/phone';

type Params = { params: Promise<{ tournamentId: string; entryId: string }> };

/**
 * GET — Telèfon i enllaç de WhatsApp d'un jugador.
 *
 * Només el veu qui gestiona el campionat o un compte amb rol `user` inscrit
 * en aquest campionat. Convidats i dispositius amb «Sóc jo» (sense compte): 403.
 * Mai es torna a cap altra ruta pública.
 */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId, entryId } = await params;
  const viewer = await getViewer(tournamentId);
  if (!viewer.account) return NextResponse.json({ error: 'Cal iniciar sessió' }, { status: 401 });

  const manages = await canManageTournament(viewer.account, tournamentId);
  const allowed = canSeePhone({
    manages,
    accountRole: viewer.account.role,
    accountHasEntry: viewer.entryId !== null,
  });
  if (!allowed) return NextResponse.json({ error: 'No tens permís per fer això' }, { status: 403 });

  const phone = await phoneOfEntry(tournamentId, entryId);
  if (phone === undefined) return NextResponse.json({ error: 'Jugador no trobat' }, { status: 404 });
  return NextResponse.json({ phone, whatsapp: whatsappUrl(phone) }, { headers: { 'Cache-Control': 'no-store' } });
}
