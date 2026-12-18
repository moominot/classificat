import { NextResponse } from 'next/server';
import { canManageTournament, getViewer } from '@/lib/authz';
import {
  buildView,
  deleteMeetup,
  getMeetup,
  loadMatches,
  meetupsEnabled,
  parseMeetupInput,
  upsertMeetup,
} from '@/lib/meetups';

type Params = { params: Promise<{ tournamentId: string }> };

const desactivat = () => NextResponse.json({ error: 'El mòdul de trobades no està activat' }, { status: 404 });

/**
 * GET — La propera trobada. Qui gestiona el campionat la veu sempre (també en
 * esborrany), amb les partides que es poden afegir. La resta només la
 * veuen un cop confirmada; si no, `meetup: null` (no es revela que n'hi ha).
 */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId } = await params;
  if (!(await meetupsEnabled(tournamentId))) return desactivat();

  const viewer = await getViewer(tournamentId);
  const manages = viewer.account ? await canManageTournament(viewer.account, tournamentId) : false;
  const meetup = await getMeetup(tournamentId);
  if (!meetup || (meetup.status !== 'confirmed' && !manages)) {
    return NextResponse.json({ meetup: null, manages, entryId: viewer.entryId });
  }
  const view = await buildView(tournamentId, meetup);
  const candidates = manages ? (await loadMatches(tournamentId)).filter((m) => !m.played) : undefined;
  return NextResponse.json({ ...view, manages, entryId: viewer.entryId, candidates });
}

/** PUT { title?, startsAt, location?, description?, status? } — Crea o edita la trobada (només qui gestiona). */
export async function PUT(req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const viewer = await getViewer(tournamentId);
  if (!viewer.account) return NextResponse.json({ error: 'Cal iniciar sessió' }, { status: 401 });
  if (!(await canManageTournament(viewer.account, tournamentId))) {
    return NextResponse.json({ error: 'No tens permís per fer això' }, { status: 403 });
  }
  if (!(await meetupsEnabled(tournamentId))) return desactivat();

  const parsed = parseMeetupInput(await req.json().catch(() => ({})));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const meetup = await upsertMeetup(tournamentId, parsed.value);
  return NextResponse.json({ id: meetup.id, status: meetup.status });
}

/** DELETE — Esborra la trobada (assistències incloses). */
export async function DELETE(_req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const viewer = await getViewer(tournamentId);
  if (!viewer.account) return NextResponse.json({ error: 'Cal iniciar sessió' }, { status: 401 });
  if (!(await canManageTournament(viewer.account, tournamentId))) {
    return NextResponse.json({ error: 'No tens permís per fer això' }, { status: 403 });
  }
  if (!(await meetupsEnabled(tournamentId))) return desactivat();
  if (!(await deleteMeetup(tournamentId))) return NextResponse.json({ error: 'No hi ha cap trobada' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
