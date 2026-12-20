import { NextResponse } from 'next/server';
import { infoToken, restableixAmbCodi, restableixAmbToken } from '@/lib/password-recovery';
import { bloquejat, clauClient, permet, registraError } from '@/lib/rate-limit';

const FINESTRA = 15 * 60 * 1000;

/** GET ?token= — Comprova un enllaç de recuperació sense gastar-lo (només diu de qui és si és vàlid). */
export async function GET(req: Request) {
  if (!permet(`reset-info:${clauClient(req)}`, 60, FINESTRA)) {
    return NextResponse.json({ error: 'Massa intents' }, { status: 429 });
  }
  const token = new URL(req.url).searchParams.get('token');
  if (!token) return NextResponse.json({ valid: false, reason: 'invalid' }, { status: 404 });
  const info = await infoToken(token);
  if (!info.valid) return NextResponse.json(info, { status: info.reason === 'invalid' ? 404 : 409 });
  return NextResponse.json(info, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * PUT — Restableix la contrasenya. Dues formes:
 *  - `{ token, password }`: amb l'enllaç que ha generat l'organització;
 *  - `{ username, code, password }`: amb un dels codis de recuperació del jugador.
 * Ruta oberta: amb límit d'intents fallits, i una sola resposta d'error per a
 * «usuari desconegut», «codi incorrecte» i «codi ja gastat».
 */
export async function PUT(req: Request) {
  const ip = clauClient(req);
  const body = await req.json().catch(() => ({}));
  const password = body.password;
  if (typeof password !== 'string' || password.length < 6) {
    return NextResponse.json({ error: 'La contrasenya ha de tenir com a mínim 6 caràcters' }, { status: 400 });
  }
  if (password.length > 200) return NextResponse.json({ error: 'Contrasenya massa llarga' }, { status: 400 });

  if (typeof body.token === 'string') {
    const k = `reset-token:${ip}`;
    if (bloquejat(k, 10)) return NextResponse.json({ error: 'Massa intents fallits: torna-ho a provar d’aquí una estona' }, { status: 429 });
    const r = await restableixAmbToken(body.token, password);
    if (!r.ok) {
      registraError(k, FINESTRA);
      return NextResponse.json({ error: r.error }, { status: r.status });
    }
    return NextResponse.json({ ok: true });
  }

  if (typeof body.username === 'string' && typeof body.code === 'string') {
    const kIp = `reset-code:${ip}`;
    const kUser = `reset-code:${body.username.trim().toLowerCase()}`;
    if (bloquejat(kIp, 10) || bloquejat(kUser, 5)) {
      return NextResponse.json({ error: 'Massa intents fallits: torna-ho a provar d’aquí una estona' }, { status: 429 });
    }
    const r = await restableixAmbCodi(body.username, body.code, password);
    if (!r.ok) {
      registraError(kIp, FINESTRA);
      registraError(kUser, FINESTRA);
      return NextResponse.json({ error: 'L’usuari o el codi no són correctes' }, { status: 403 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Cal un enllaç o un usuari i un codi de recuperació' }, { status: 400 });
}
