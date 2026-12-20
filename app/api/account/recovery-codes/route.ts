import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { accounts } from '@/db/schema';
import { verifyPassword } from '@/lib/auth';
import { requireAccount } from '@/lib/authz';
import { codisRestants, generaCodis } from '@/lib/password-recovery';
import { bloquejat, netejaErrors, registraError } from '@/lib/rate-limit';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** GET — Quants codis de recuperació et queden (mai els codis). */
export async function GET() {
  const guard = await requireAccount();
  if (guard.error) return guard.error;
  return NextResponse.json({ restants: await codisRestants(guard.account.id) }, { headers: NO_STORE });
}

/**
 * POST { password } — Genera codis de recuperació nous (els anteriors deixen de
 * valer). Es mostren **una sola vegada**; cal confirmar amb la contrasenya.
 */
export async function POST(req: Request) {
  const guard = await requireAccount();
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const clau = `pw:${guard.account.id}`;
  if (bloquejat(clau, 5)) return NextResponse.json({ error: 'Massa intents fallits: torna-ho a provar d’aquí 15 minuts' }, { status: 429 });

  const [row] = await db.select({ hash: accounts.passwordHash }).from(accounts).where(eq(accounts.id, guard.account.id));
  if (typeof body.password !== 'string' || !row || !verifyPassword(body.password, row.hash)) {
    registraError(clau, 15 * 60 * 1000);
    return NextResponse.json({ error: 'La contrasenya no és correcta' }, { status: 403 });
  }
  netejaErrors(clau);
  return NextResponse.json({ codes: await generaCodis(guard.account.id) }, { status: 201, headers: NO_STORE });
}
