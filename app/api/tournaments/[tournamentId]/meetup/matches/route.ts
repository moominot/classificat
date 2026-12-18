import { NextResponse } from 'next/server';
import { canManageTournament, getViewer } from '@/lib/authz';
import { getMeetup, meetupsEnabled, setPlannedMatches } from '@/lib/meetups';

type Params = { params: Promise<{ tournamentId: string }> };

/** PUT { matchIds: string[] } — Les partides que tocaria jugar a la trobada (només qui gestiona). */
export async function PUT(req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const viewer = await getViewer(tournamentId);
  if (!viewer.account) return NextResponse.json({ error: 'Cal iniciar sessió' }, { status: 401 });
  if (!(await canManageTournament(viewer.account, tournamentId))) {
    return NextResponse.json({ error: 'No tens permís per fer això' }, { status: 403 });
  }
  if (!(await meetupsEnabled(tournamentId))) {
    return NextResponse.json({ error: 'El mòdul de trobades no està activat' }, { status: 404 });
  }
  const meetup = await getMeetup(tournamentId);
  if (!meetup) return NextResponse.json({ error: 'No hi ha cap trobada' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.matchIds) || body.matchIds.length > 500 || !body.matchIds.every((x: unknown) => typeof x === 'string')) {
    return NextResponse.json({ error: 'Llista de partides no vàlida' }, { status: 400 });
  }
  const r = await setPlannedMatches(tournamentId, meetup.id, body.matchIds);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, count: r.value });
}
