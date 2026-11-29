import { NextResponse } from 'next/server';
import { requireTournamentAccess } from '@/lib/authz';
import { clampInterval, getSyncState, saveSyncState } from '@/lib/barruf-sync';

type Params = { params: Promise<{ tournamentId: string }> };

/** GET — Estat de l'enviament automàtic al BARRUF i de l'últim enviament. */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;
  return NextResponse.json(await getSyncState(tournamentId));
}

/**
 * PUT — Activa o desactiva l'enviament automàtic, en canvia la periodicitat o
 * el reprèn després d'una aturada per clau no vàlida. Les dades del formulari
 * (`extra`) es desen perquè el planificador construeixi el mateix cos.
 */
export async function PUT(req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const state = await getSyncState(tournamentId);
  const now = Date.now();

  if (body.extra !== undefined) {
    const data = body.extra?.data;
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      return NextResponse.json({ error: 'Cal la data del campionat (AAAA-MM-DD)' }, { status: 400 });
    }
    state.extra = {
      data,
      organitzador: body.extra.organitzador || undefined,
      clubOrganitzador: body.extra.clubOrganitzador || undefined,
    };
  }
  if (body.intervalMinutes !== undefined) state.intervalMinutes = clampInterval(body.intervalMinutes);

  if (typeof body.enabled === 'boolean') {
    if (body.enabled && !state.extra) {
      return NextResponse.json({ error: 'Cal la data del campionat per programar l\'enviament' }, { status: 400 });
    }
    if (body.enabled && !state.enabled) {
      state.nextAttemptAt = now; // el primer enviament és ara
      state.attempts = 0;
      state.paused = null;
      state.finalSent = false;
    }
    state.enabled = body.enabled;
  }

  if (body.resume === true) {
    state.paused = null;
    state.nextAttemptAt = now;
    state.attempts = 0;
  }

  await saveSyncState(tournamentId, state);
  return NextResponse.json(state);
}
