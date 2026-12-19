import { NextResponse } from 'next/server';
import { requireTournamentAccess } from '@/lib/authz';
import { llistaSolicituds } from '@/lib/account-requests';

type Params = { params: Promise<{ tournamentId: string }> };

/** GET — Les sol·licituds de compte obertes d'aquesta competició (només qui la gestiona; hi ha contactes). */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;
  return NextResponse.json(await llistaSolicituds(tournamentId, true), { headers: { 'Cache-Control': 'no-store' } });
}
