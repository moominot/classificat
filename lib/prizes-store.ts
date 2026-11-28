import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { questionDefinitions } from '@/db/schema';
import { loadTags } from '@/lib/db-helpers';
import { getSetting, setSetting } from '@/lib/settings';
import {
  DEFAULT_SETTING,
  GENERAL_KEY,
  GENERAL_PLACES,
  orderKeys,
  sanitizeConfig,
  type PrizeItem,
  type PrizesConfig,
} from '@/lib/prizes';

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

/**
 * Tots els premis possibles d'un campionat, de més a menys importància: la
 * general (sempre), una classificació per cada pregunta del rànquing i una
 * per cada etiqueta, amb el que n'hagi triat l'admin.
 */
export async function loadPrizeItems(tournamentId: string) {
  const [config, preguntes, etiquetes] = await Promise.all([
    getPrizesConfig(tournamentId),
    db.select().from(questionDefinitions).where(eq(questionDefinitions.tournamentId, tournamentId)).orderBy(asc(questionDefinitions.order)),
    loadTags(tournamentId),
  ]);
  const metriques = preguntes.filter((q) => q.showInRanking && q.aggregate !== 'none');
  const candidats = [
    ...metriques.map((q) => ({ key: `q:${q.key}`, label: q.label, tipus: 'pregunta' as const })),
    ...etiquetes.map((t) => ({ key: `t:${t.id}`, label: `Etiqueta ${t.name}`, tipus: 'etiqueta' as const })),
  ];
  const perKey = new Map(candidats.map((c) => [c.key, c]));
  const items: PrizeItem[] = [
    { key: GENERAL_KEY, label: 'Classificació general', tipus: 'general', enabled: true, accumulable: true, places: GENERAL_PLACES },
    ...orderKeys(candidats.map((c) => c.key), config.order).map((key) => {
      const c = perKey.get(key)!;
      const st = config.settings[key] ?? DEFAULT_SETTING;
      return { key, label: c.label, tipus: c.tipus, enabled: st.enabled, accumulable: st.accumulable, places: st.places };
    }),
  ];
  return { items, metriques, etiquetes };
}
