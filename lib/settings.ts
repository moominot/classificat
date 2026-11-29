import { eq, like } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings } from '@/db/schema';
import { DEFAULT_AI_MODEL, isAiModel } from '@/lib/ai-models';

/** Configuració global d'abast d'aplicació (clau-valor), p. ex. la connexió amb el BARRUF. */

export async function getSetting(key: string): Promise<string | null> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Les claus que comencen per un prefix, amb el seu valor. */
export async function listSettings(prefix: string): Promise<{ key: string; value: string | null }[]> {
  const rows = await db.select().from(appSettings).where(like(appSettings.key, `${prefix}%`));
  return rows.map((r) => ({ key: r.key, value: r.value }));
}

export async function deleteSetting(key: string): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, key));
}

/**
 * Clau de l'API d'Anthropic per llegir fotos (full de puntuació i tauler): la
 * desada a Servidor té prioritat sobre la variable d'entorn `ANTHROPIC_API_KEY`.
 */
export async function getAnthropicKey(): Promise<string | null> {
  return (await getSetting('anthropic_api_key')) || process.env.ANTHROPIC_API_KEY || null;
}

/** D'on surt la clau, sense revelar-la. */
export async function getAnthropicKeySource(): Promise<'setting' | 'env' | 'none'> {
  if (await getSetting('anthropic_api_key')) return 'setting';
  return process.env.ANTHROPIC_API_KEY ? 'env' : 'none';
}

/** Model de Claude per llegir fotos: el triat a Servidor o, si no, el per defecte. */
export async function getAiModel(): Promise<string> {
  const saved = await getSetting('anthropic_model');
  return isAiModel(saved) ? saved : DEFAULT_AI_MODEL;
}

export interface BarrufConfig {
  apiUrl: string;
  apiKey: string;
}

/** `null` si l'adreça o la clau encara no s'han configurat a `/configuracio`. */
export async function getBarrufConfig(): Promise<BarrufConfig | null> {
  const [apiUrl, apiKey] = await Promise.all([
    getSetting('barruf_api_url'),
    getSetting('barruf_api_key'),
  ]);
  if (!apiUrl || !apiKey) return null;
  return { apiUrl: apiUrl.replace(/\/+$/, ''), apiKey };
}
