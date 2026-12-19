import { NextResponse } from 'next/server';
import { requireTournamentAccess } from '@/lib/authz';
import { revisaSolicitud } from '@/lib/account-requests';

type Params = { params: Promise<{ tournamentId: string; requestId: string }> };

/**
 * PATCH { action: 'approve' | 'regenerate' | 'reject' }
 *
 * Aprovar genera una invitació d'un sol ús (caduca en 7 dies) i en torna
 * l'enllaç **una sola vegada**: l'organització l'envia a la persona pel
 * contacte que ha deixat. «regenerate» anul·la l'enllaç anterior i en fa un de nou.
 */
export async function PATCH(req: Request, { params }: Params) {
  const { tournamentId, requestId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  if (body.action !== 'approve' && body.action !== 'regenerate' && body.action !== 'reject') {
    return NextResponse.json({ error: 'Acció no vàlida' }, { status: 400 });
  }
  const r = await revisaSolicitud(tournamentId, requestId, body.action, guard.account.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, url: r.url, expiresAt: r.expiresAt }, { headers: { 'Cache-Control': 'no-store' } });
}
