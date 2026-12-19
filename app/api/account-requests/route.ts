import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { creaSolicitud, validaSolicitud } from '@/lib/account-requests';
import { getCurrentAccount } from '@/lib/authz';
import { clauClient, permet } from '@/lib/rate-limit';
import { DEVICE_COOKIE } from '@/lib/session';

/**
 * POST { entryId, contact, message? } — Un convidat demana un compte.
 *
 * Ruta oberta, així que: cal que el dispositiu hagi dit qui és en aquesta
 * inscripció («Sóc jo»), hi ha límit d'intents i **mai** s'aprova sola:
 * l'organització de la competició verifica la identitat pel contacte i genera
 * una invitació d'un sol ús.
 */
export async function POST(req: Request) {
  if (!permet(`sol-compte:ip:${clauClient(req)}`, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Massa intents: torna-ho a provar d’aquí una estona' }, { status: 429 });
  }
  if (await getCurrentAccount()) {
    return NextResponse.json({ error: 'Ja has iniciat sessió' }, { status: 400 });
  }

  const deviceId = (await cookies()).get(DEVICE_COOKIE)?.value ?? null;

  const v = validaSolicitud(await req.json().catch(() => ({})));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  // El límit per dispositiu només compta peticions ben formades.
  if (deviceId && !permet(`sol-compte:dev:${deviceId}`, 5, 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Massa sol·licituds des d’aquest dispositiu' }, { status: 429 });
  }

  const r = await creaSolicitud(deviceId, v.value);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, existent: r.existent }, { status: r.existent ? 200 : 201 });
}
