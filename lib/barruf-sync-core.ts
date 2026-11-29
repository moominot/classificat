import { createHash } from 'node:crypto';

/**
 * Regles (pures) de l'enviament programat al BARRUF: quan s'envia, com es
 * classifica la resposta i quant s'espera abans de reintentar. L'E/S és a
 * `lib/barruf-sync.ts`.
 */

export const MAX_BODY_BYTES = 5 * 1024 * 1024;
export const MAX_RETRIES = 5;
export const MIN_INTERVAL_MINUTES = 5;
export const DEFAULT_INTERVAL_MINUTES = 15;

export function hashBody(body: string): string {
  return createHash('sha256').update(body).digest('hex');
}

/** Cada enviament és una versió nova i el BARRUF substitueix l'anterior: només es salta si el cos no ha canviat. */
export function decideSend(opts: {
  hash: string;
  lastHash: string | null;
  /** Hash d'un cos que el BARRUF va rebutjar (400/413/422): no es reintenta tal qual. */
  failedHash: string | null;
  force: boolean;
}): { send: true } | { send: false; reason: 'unchanged' | 'rejected_before' } {
  if (opts.force) return { send: true };
  if (opts.lastHash !== null && opts.hash === opts.lastHash) return { send: false, reason: 'unchanged' };
  if (opts.failedHash !== null && opts.hash === opts.failedHash) return { send: false, reason: 'rejected_before' };
  return { send: true };
}

export type ResponseKind = 'ok' | 'auth' | 'invalid' | 'too_large' | 'retry';

/** 2xx → ok; 401 → clau no vàlida; 400/422 → dades rebutjades; 413 → massa gran; la resta (5xx, 429…) → es reintenta. */
export function classifyStatus(status: number): ResponseKind {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 401) return 'auth';
  if (status === 400 || status === 422) return 'invalid';
  if (status === 413) return 'too_large';
  return 'retry';
}

/** Espera creixent entre reintents: 1, 2, 4, 8, 16 minuts. */
export function backoffMinutes(attempt: number): number {
  return 2 ** Math.max(0, attempt - 1);
}

export interface DueState {
  enabled: boolean;
  paused: 'auth' | null;
  nextAttemptAt: number | null;
  finalSent: boolean;
}

/**
 * Toca enviar? Mentre la competició no és `finished`, quan arriba `nextAttemptAt`;
 * en acabar, un darrer enviament (i després res més).
 */
export function isDue(state: DueState, tournamentStatus: string, now: number): boolean {
  if (!state.enabled || state.paused) return false;
  if (tournamentStatus === 'finished') return !state.finalSent;
  return state.nextAttemptAt === null || now >= state.nextAttemptAt;
}
