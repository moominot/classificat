import { getSetting, setSetting } from '@/lib/settings';

/**
 * Límit de lectures amb Claude per partida: les fotos les pot pujar qualsevol
 * persona mentre la ronda és oberta (lib/authz.ts → canReportResult) i cada
 * lectura té cost. La foto es desa sempre; només es limita la crida a Claude.
 * Qui gestiona el campionat no hi té límit (es decideix a la ruta).
 */
export const MAX_AI_USES_PER_MATCH = 3;
export const MIN_GAP_MS = 5_000;

type Uso = { count: number; last: number };

export async function reserveAiUse(
  matchId: string,
  kind: 'sheet' | 'board'
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const key = `ai_uses:${matchId}:${kind}`;
  let uso: Uso = { count: 0, last: 0 };
  try {
    const raw = await getSetting(key);
    if (raw) uso = JSON.parse(raw) as Uso;
  } catch {
    // dades il·legibles: es tracten com a primer ús
  }

  const ara = Date.now();
  if (uso.count >= MAX_AI_USES_PER_MATCH) {
    return {
      ok: false,
      reason: `S'ha arribat al màxim de ${MAX_AI_USES_PER_MATCH} lectures amb IA per a aquesta partida: introdueix les dades a mà.`,
    };
  }
  if (ara - uso.last < MIN_GAP_MS) {
    return { ok: false, reason: 'Espera uns segons abans de tornar a analitzar una foto.' };
  }

  await setSetting(key, JSON.stringify({ count: uso.count + 1, last: ara }));
  return { ok: true };
}
