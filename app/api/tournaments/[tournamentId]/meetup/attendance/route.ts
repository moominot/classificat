import { NextResponse } from 'next/server';
import { canManageTournament, getViewer } from '@/lib/authz';
import { clearAttendance, getMeetup, meetupsEnabled, parseAttendanceBody, saveAttendance } from '@/lib/meetups';

type Params = { params: Promise<{ tournamentId: string }> };

/**
 * POST { status: 'confirmed' | 'declined' | 'pending', matchId?, rivalContacted?, entryId? }
 *
 * Un jugador identificat marca el seu propi estat (i la partida que jugarà,
 * entre les previstes). Qui gestiona pot marcar qualsevol jugador i el que
 * marca mana; `pending` (desfer la marca) només ho pot fer l'admin.
 * La identitat és declarada, no demostrada (com a la presència de ronda).
 */
export async function POST(req: Request, { params }: Params) {
  const { tournamentId } = await params;
  if (!(await meetupsEnabled(tournamentId))) {
    return NextResponse.json({ error: 'El mòdul de trobades no està activat' }, { status: 404 });
  }
  const parsed = parseAttendanceBody(await req.json().catch(() => ({})));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const body = parsed.value;

  const viewer = await getViewer(tournamentId);
  const manages = viewer.account ? await canManageTournament(viewer.account, tournamentId) : false;

  const meetup = await getMeetup(tournamentId);
  // Als no-admins un esborrany no existeix.
  if (!meetup || (meetup.status !== 'confirmed' && !manages)) {
    return NextResponse.json({ error: 'No hi ha cap trobada confirmada' }, { status: 404 });
  }

  const entryId = manages && body.entryId ? body.entryId : viewer.entryId;
  if (!entryId) return NextResponse.json({ error: 'Cal que t’identifiquis com a jugador' }, { status: 403 });
  if (body.status === 'pending' && !manages) {
    return NextResponse.json({ error: 'Només l’organitzador pot tornar a pendent' }, { status: 403 });
  }

  if (body.status === 'pending') {
    await clearAttendance(meetup.id, entryId);
    return NextResponse.json({ ok: true });
  }

  const r = await saveAttendance({
    meetupId: meetup.id,
    tournamentId,
    entryId,
    status: body.status,
    matchId: body.matchId,
    rivalContacted: body.rivalContacted,
    source: manages ? 'admin' : 'player',
    deviceId: viewer.deviceId,
    accountId: viewer.account?.id ?? null,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
