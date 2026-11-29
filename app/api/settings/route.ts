import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { isAiModel } from '@/lib/ai-models';
import { deleteSetting, getAiModel, getAnthropicKeySource, getSetting, setSetting } from '@/lib/settings';

/**
 * Configuració global de l'aplicació: la connexió amb el BARRUF i la clau de
 * l'API d'Anthropic. Les claus no es tornen mai.
 */

export async function GET() {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const [apiUrl, apiKey] = await Promise.all([
    getSetting('barruf_api_url'),
    getSetting('barruf_api_key'),
  ]);

  // La clau no es torna mai, igual que les contrasenyes: només si n'hi ha una desada.
  return NextResponse.json({
    barrufApiUrl: apiUrl,
    barrufApiKeyConfigured: Boolean(apiKey),
    anthropicKeySource: await getAnthropicKeySource(),
    anthropicModel: await getAiModel(),
    publicBaseUrl: await getSetting('public_base_url'),
  });
}

export async function PATCH(req: Request) {
  const guard = await requireRole('superadmin');
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const { barrufApiUrl, barrufApiKey, anthropicApiKey, clearAnthropicApiKey, anthropicModel, publicBaseUrl } = body;

  if (barrufApiUrl !== undefined) {
    if (typeof barrufApiUrl !== 'string' || barrufApiUrl.trim().length === 0) {
      return NextResponse.json({ error: "Cal l'adreça de l'API" }, { status: 400 });
    }
    await setSetting('barruf_api_url', barrufApiUrl.trim());
  }

  // Una clau buida es descarta en lloc d'esborrar l'existent: el formulari
  // la deixa en blanc quan no se'n vol canviar el valor desat.
  if (typeof barrufApiKey === 'string' && barrufApiKey.trim().length > 0) {
    await setSetting('barruf_api_key', barrufApiKey.trim());
  }

  // Clau d'Anthropic (lectura de fotos): buida = no canviar; `clear` l'esborra.
  if (typeof anthropicApiKey === 'string' && anthropicApiKey.trim().length > 0) {
    await setSetting('anthropic_api_key', anthropicApiKey.trim());
  }
  if (clearAnthropicApiKey === true) await deleteSetting('anthropic_api_key');

  // Adreça pública de l'app (enllaços a imatges de l'enviament al BARRUF); buida = esborrar.
  if (typeof publicBaseUrl === 'string') {
    const url = publicBaseUrl.trim().replace(/\/+$/, '');
    if (url && !/^https?:\/\//i.test(url)) {
      return NextResponse.json({ error: "L'adreça pública ha de començar per http:// o https://" }, { status: 400 });
    }
    if (url) await setSetting('public_base_url', url);
    else await deleteSetting('public_base_url');
  }

  if (anthropicModel !== undefined) {
    if (!isAiModel(anthropicModel)) return NextResponse.json({ error: 'Model no vàlid' }, { status: 400 });
    await setSetting('anthropic_model', anthropicModel);
  }

  return NextResponse.json({ ok: true, anthropicKeySource: await getAnthropicKeySource(), anthropicModel: await getAiModel() });
}
