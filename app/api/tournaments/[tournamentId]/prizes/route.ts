import { NextResponse } from 'next/server';
import { requireTournamentAccess } from '@/lib/authz';
import { sanitizeConfig } from '@/lib/prizes';
import { getPrizesConfig, savePrizesConfig } from '@/lib/prizes-store';

type Params = { params: Promise<{ tournamentId: string }> };

/** GET — la configuració de premis (només per a qui gestiona el campionat). */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;
  return NextResponse.json(await getPrizesConfig(tournamentId));
}

/** PUT — desa l'ordre i els ajustos de cada premi. */
export async function PUT(req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Cal order i settings' }, { status: 400 });
  }
  const config = sanitizeConfig(body);
  await savePrizesConfig(tournamentId, config);
  return NextResponse.json(config);
}
