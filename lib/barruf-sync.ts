import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { tournaments } from '@/db/schema';
import { buildCampionatPayload, type CampionatExtra } from '@/lib/barruf-export';
import {
  backoffMinutes,
  classifyStatus,
  decideSend,
  DEFAULT_INTERVAL_MINUTES,
  hashBody,
  isDue,
  MAX_BODY_BYTES,
  MAX_RETRIES,
  MIN_INTERVAL_MINUTES,
} from '@/lib/barruf-sync-core';
import { getBarrufConfig, getSetting, listSettings, setSetting } from '@/lib/settings';

/**
 * Enviament (manual o programat) d'una competició al BARRUF. Una sola lògica:
 * la ruta `barruf/enviar` i el planificador (`instrumentation.ts`) criden
 * `sendToBarruf`. L'estat de cada competició es desa a `app_settings`.
 */

export interface SyncState {
  enabled: boolean;
  intervalMinutes: number;
  /** Dades del formulari d'enviament, perquè el planificador pugui construir el mateix cos. */
  extra: CampionatExtra | null;
  paused: 'auth' | null;
  nextAttemptAt: number | null;
  attempts: number;
  finalSent: boolean;
  lastAt: number | null;
  lastHash: string | null;
  lastVersio: number | null;
  lastEstat: string | null;
  lastError: string | null;
  lastErrors: string[] | null;
  lastErrorAt: number | null;
  failedHash: string | null;
}

const key = (tournamentId: string) => `barruf_sync:${tournamentId}`;
const PREFIX = 'barruf_sync:';

export const EMPTY_STATE: SyncState = {
  enabled: false,
  intervalMinutes: DEFAULT_INTERVAL_MINUTES,
  extra: null,
  paused: null,
  nextAttemptAt: null,
  attempts: 0,
  finalSent: false,
  lastAt: null,
  lastHash: null,
  lastVersio: null,
  lastEstat: null,
  lastError: null,
  lastErrors: null,
  lastErrorAt: null,
  failedHash: null,
};

function parseState(raw: string | null): SyncState {
  if (!raw) return { ...EMPTY_STATE };
  try {
    return { ...EMPTY_STATE, ...(JSON.parse(raw) as Partial<SyncState>) };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export async function getSyncState(tournamentId: string): Promise<SyncState> {
  return parseState(await getSetting(key(tournamentId)));
}

export async function saveSyncState(tournamentId: string, state: SyncState): Promise<void> {
  await setSetting(key(tournamentId), JSON.stringify(state));
}

export function clampInterval(minutes: unknown): number {
  const n = Math.round(Number(minutes));
  return Number.isFinite(n) ? Math.max(MIN_INTERVAL_MINUTES, n) : DEFAULT_INTERVAL_MINUTES;
}

/** Adreça pública de l'app (per als enllaços a imatges), de la configuració o de l'entorn. */
export async function getPublicBaseUrl(): Promise<string | null> {
  return (await getSetting('public_base_url')) || process.env.PUBLIC_BASE_URL || null;
}

export interface SendResult {
  /** Estat HTTP que s'ha de tornar a qui ho ha demanat. */
  status: number;
  body: Record<string, unknown>;
  skipped?: 'unchanged' | 'rejected_before';
  partidesOmeses?: number;
}

/**
 * Envia la competició al BARRUF i en desa el resultat. `force` salta la
 * comprovació del hash (enviament manual). Mai llança: tot error queda a `lastError`.
 */
export async function sendToBarruf(
  tournamentId: string,
  opts: { force: boolean; extra?: CampionatExtra; baseUrl?: string | null }
): Promise<SendResult> {
  const config = await getBarrufConfig();
  if (!config) {
    return { status: 503, body: { error: 'La connexió amb el BARRUF no està configurada (menú del compte → Servidor)' } };
  }

  const state = await getSyncState(tournamentId);
  const now = Date.now();
  if (opts.extra) state.extra = opts.extra;
  const extra = state.extra;
  if (!extra) {
    return { status: 400, body: { error: 'Falta la data del campionat per enviar-lo.' } };
  }

  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
  if (!tournament) return { status: 404, body: { error: 'Competició no trobada' } };

  const baseUrl = opts.baseUrl ?? (await getPublicBaseUrl());
  const { payload, partidesOmeses } = await buildCampionatPayload(tournamentId, extra, { baseUrl });
  const body = JSON.stringify(payload);
  const hash = hashBody(body);

  const decision = decideSend({ hash, lastHash: state.lastHash, failedHash: state.failedHash, force: opts.force });
  if (!decision.send) {
    state.nextAttemptAt = now + state.intervalMinutes * 60_000;
    if (tournament.status === 'finished') state.finalSent = true;
    await saveSyncState(tournamentId, state);
    return { status: 200, body: { omes: decision.reason }, skipped: decision.reason, partidesOmeses };
  }

  const fail = async (kind: 'invalid' | 'too_large' | 'auth' | 'retry', message: string, errors: string[] | null, status: number, upstream: Record<string, unknown> = {}): Promise<SendResult> => {
    state.lastError = message;
    state.lastErrors = errors;
    state.lastErrorAt = now;
    if (kind === 'auth') {
      state.paused = 'auth'; // clau no vàlida: no té sentit seguir intentant-ho
      state.nextAttemptAt = null;
    } else if (kind === 'retry') {
      state.attempts += 1;
      state.nextAttemptAt =
        state.attempts >= MAX_RETRIES
          ? now + state.intervalMinutes * 60_000 // s'ha esgotat: es torna a provar al proper interval
          : now + backoffMinutes(state.attempts) * 60_000;
      if (state.attempts >= MAX_RETRIES) state.attempts = 0;
    } else {
      state.failedHash = hash; // no es reintenta el mateix cos
      state.nextAttemptAt = now + state.intervalMinutes * 60_000;
    }
    await saveSyncState(tournamentId, state);
    return { status, body: { ...upstream, error: message, ...(errors ? { errors } : {}) }, partidesOmeses };
  };

  if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
    return fail('too_large', 'El cos supera els 5 MB que admet el BARRUF.', null, 413);
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${config.apiUrl}/campionats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body,
    });
  } catch {
    return fail('retry', "No s'ha pogut contactar amb el BARRUF.", null, 502);
  }

  const upstreamBody = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = classifyStatus(upstream.status);
  const errors = Array.isArray(upstreamBody.errors) ? upstreamBody.errors.map(String) : null;

  if (kind === 'ok') {
    state.lastAt = now;
    state.lastHash = hash;
    state.lastVersio = typeof upstreamBody.versio === 'number' ? upstreamBody.versio : state.lastVersio;
    state.lastEstat = typeof upstreamBody.estat === 'string' ? upstreamBody.estat : 'pendent';
    state.lastError = null;
    state.lastErrors = null;
    state.lastErrorAt = null;
    state.failedHash = null;
    state.attempts = 0;
    state.nextAttemptAt = now + state.intervalMinutes * 60_000;
    if (tournament.status === 'finished') state.finalSent = true;
    await saveSyncState(tournamentId, state);
    return { status: upstream.status, body: upstreamBody, partidesOmeses };
  }

  const missatge =
    kind === 'auth'
      ? 'La clau del BARRUF no és vàlida: la programació s\'ha aturat. Revisa la clau a Servidor i reprèn-la.'
      : kind === 'invalid'
        ? 'El BARRUF ha rebutjat les dades (no es reintenta fins que canviïn).'
        : kind === 'too_large'
          ? 'El cos supera els 5 MB que admet el BARRUF.'
          : `El BARRUF ha respost amb un error (${upstream.status}); es reintenta amb espera creixent.`;
  return fail(kind, missatge, errors, upstream.status, upstreamBody);
}

let running = false;

/** Un pas del planificador: envia les competicions amb enviament automàtic que toquen. */
export async function runScheduledSends(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const rows = await listSettings(PREFIX);
    for (const row of rows) {
      const tournamentId = row.key.slice(PREFIX.length);
      const state = parseState(row.value);
      if (!state.enabled || state.paused) continue;
      const [tournament] = await db.select({ status: tournaments.status }).from(tournaments).where(eq(tournaments.id, tournamentId));
      if (!tournament) continue;
      if (!isDue(state, tournament.status, Date.now())) continue;
      try {
        await sendToBarruf(tournamentId, { force: false });
      } catch (err) {
        console.error(`Enviament programat al BARRUF (${tournamentId}):`, err);
      }
    }
  } finally {
    running = false;
  }
}
