import { getSetting, setSetting } from '@/lib/settings';
import { sanitizeConfig, type PrizesConfig } from '@/lib/prizes';

/** Persistència de la configuració de premis (clau-valor per campionat). */
const settingKey = (tournamentId: string) => `prizes:${tournamentId}`;

export async function getPrizesConfig(tournamentId: string): Promise<PrizesConfig> {
  const raw = await getSetting(settingKey(tournamentId));
  if (!raw) return { order: [], settings: {} };
  try {
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return { order: [], settings: {} };
  }
}

export async function savePrizesConfig(tournamentId: string, config: PrizesConfig): Promise<void> {
  await setSetting(settingKey(tournamentId), JSON.stringify(sanitizeConfig(config)));
}
