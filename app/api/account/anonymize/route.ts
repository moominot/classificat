import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { accounts, people } from '@/db/schema';
import { verifyPassword } from '@/lib/auth';
import { getSession, requireAccount } from '@/lib/authz';
import { bloquejat, registraError } from '@/lib/rate-limit';

/**
 * POST { password } — Esborra les dades personals pròpies i el compte.
 *
 * Els resultats històrics es conserven: la persona queda com a «Jugador
 * anònim» (docs/pla-rols.md §14.4). Cal confirmar amb la contrasenya. Només
 * per a jugadors: un administrador ho ha de fer el superadmin (perquè no es
 * quedin competicions sense responsable).
 */
export async function POST(req: Request) {
  const guard = await requireAccount();
  if (guard.error) return guard.error;
  if (guard.account.role !== 'user') {
    return NextResponse.json({ error: 'Els administradors ho han de demanar al superadmin' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const clau = `pw:${guard.account.id}`;
  if (bloquejat(clau, 5)) {
    return NextResponse.json({ error: 'Massa intents fallits: torna-ho a provar d’aquí 15 minuts' }, { status: 429 });
  }
  const [row] = await db.select({ hash: accounts.passwordHash }).from(accounts).where(eq(accounts.id, guard.account.id));
  if (typeof body.password !== 'string' || !row || !verifyPassword(body.password, row.hash)) {
    registraError(clau, 15 * 60 * 1000);
    return NextResponse.json({ error: 'La contrasenya no és correcta' }, { status: 403 });
  }

  try {
    db.transaction((tx) => {
      tx.update(people)
        .set({
          displayName: 'Jugador anònim',
          fullName: null,
          alias: null,
          photoUrl: null,
          club: null,
          phone: null,
          email: null,
          barrufNumero: null,
          shareContact: false,
          isAnonymized: true,
        })
        .where(eq(people.id, guard.account.personId))
        .run();
      tx.delete(accounts).where(eq(accounts.id, guard.account.id)).run();
    });
  } catch {
    return NextResponse.json({ error: 'No s’ha pogut esborrar el compte' }, { status: 409 });
  }

  const session = await getSession();
  session.destroy();
  return NextResponse.json({ ok: true });
}
