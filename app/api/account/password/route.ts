import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { accounts } from '@/db/schema';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { requireAccount } from '@/lib/authz';

/** PUT { current, next } — Canvia la contrasenya pròpia (cal la d'ara). */
export async function PUT(req: Request) {
  const guard = await requireAccount();
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  if (typeof body.current !== 'string' || typeof body.next !== 'string') {
    return NextResponse.json({ error: 'Cal la contrasenya actual i la nova' }, { status: 400 });
  }
  if (body.next.length < 6) {
    return NextResponse.json({ error: 'La contrasenya nova ha de tenir com a mínim 6 caràcters' }, { status: 400 });
  }
  if (body.next === body.current) {
    return NextResponse.json({ error: 'La nova ha de ser diferent de l’actual' }, { status: 400 });
  }

  const [row] = await db.select({ hash: accounts.passwordHash }).from(accounts).where(eq(accounts.id, guard.account.id));
  if (!row || !verifyPassword(body.current, row.hash)) {
    return NextResponse.json({ error: 'La contrasenya actual no és correcta' }, { status: 403 });
  }

  await db.update(accounts).set({ passwordHash: hashPassword(body.next) }).where(eq(accounts.id, guard.account.id));
  return NextResponse.json({ ok: true });
}
