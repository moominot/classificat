import { NextResponse } from 'next/server';
import { requireTournamentAccess } from '@/lib/authz';
import { getPublicBaseUrl, sendToBarruf } from '@/lib/barruf-sync';
import { getSetting, setSetting } from '@/lib/settings';

type Params = { params: Promise<{ tournamentId: string }> };

/** L'adreça pública que fa servir qui ha fet la petició, si no és local. */
function originFromRequest(req: Request): string | null {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!host || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(host)) return null;
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0] ?? 'https';
  return `${proto}://${host}`;
}

/**
 * POST — Envia els resultats d'una competició al BARRUF (docs/api.md).
 *
 * No es publica directament: el BARRUF ho deixa pendent fins que un gestor
 * el revisa i l'importa. Es pot enviar a mig torneig; cada enviament és una
 * versió nova del mateix `id_extern` (el slug de la competició). La lògica és
 * la mateixa que fa servir l'enviament programat (`lib/barruf-sync.ts`); aquí
 * l'enviament és sempre manual i, per tant, no es salta per «cos sense canvis».
 */
export async function POST(req: Request, { params }: Params) {
  const { tournamentId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const { data, organitzador, clubOrganitzador } = body;
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return NextResponse.json({ error: 'Cal la data del campionat (AAAA-MM-DD)' }, { status: 400 });
  }

  // Els enllaços a les imatges han de ser públics: si no hi ha adreça pública
  // configurada, s'aprèn la de la primera petició que no sigui local.
  let baseUrl = await getPublicBaseUrl();
  if (!baseUrl) {
    baseUrl = originFromRequest(req);
    if (baseUrl && !(await getSetting('public_base_url'))) await setSetting('public_base_url', baseUrl);
  }

  const result = await sendToBarruf(tournamentId, {
    force: true,
    baseUrl,
    extra: {
      data,
      organitzador: organitzador || undefined,
      clubOrganitzador: clubOrganitzador || undefined,
    },
  });

  return NextResponse.json({ ...result.body, partidesOmeses: result.partidesOmeses }, { status: result.status });
}
