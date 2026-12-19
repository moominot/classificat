import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { accounts, people } from '@/db/schema';
import { requireAccount } from '@/lib/authz';

const NO_STORE = { 'Cache-Control': 'no-store' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** GET — Les dades personals pròpies (només el titular del compte). */
export async function GET() {
  const guard = await requireAccount();
  if (guard.error) return guard.error;

  const [row] = await db
    .select({
      username: accounts.username,
      displayName: people.displayName,
      fullName: people.fullName,
      alias: people.alias,
      club: people.club,
      email: people.email,
      barrufNumero: people.barrufNumero,
    })
    .from(accounts)
    .innerJoin(people, eq(people.id, accounts.personId))
    .where(eq(accounts.id, guard.account.id));
  return NextResponse.json({ ...row, role: guard.account.role }, { headers: NO_STORE });
}

/**
 * PATCH { displayName?, fullName?, alias?, club?, email? } — Edita les dades pròpies.
 * El telèfon i el consentiment tenen la seva ruta (`/api/account/contact`);
 * el número BARRUF només el vincula l'organització.
 */
export async function PATCH(req: Request) {
  const guard = await requireAccount();
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const updates: Partial<typeof people.$inferInsert> = {};

  const text = (v: unknown, max: number, nom: string, obligatori = false): string | null | { error: string } => {
    if (v === null || v === '') return obligatori ? { error: `${nom} no pot ser buit` } : null;
    if (typeof v !== 'string') return { error: `${nom} no vàlid` };
    const t = v.trim();
    if (!t) return obligatori ? { error: `${nom} no pot ser buit` } : null;
    if (t.length > max) return { error: `${nom} massa llarg` };
    return t;
  };

  for (const [camp, max, nom, obligatori] of [
    ['displayName', 100, 'Nom', true],
    ['fullName', 150, 'Nom complet', false],
    ['alias', 60, 'Àlies', false],
    ['club', 100, 'Club', false],
  ] as const) {
    if (body[camp] === undefined) continue;
    const r = text(body[camp], max, nom, obligatori);
    if (r !== null && typeof r === 'object') return NextResponse.json({ error: r.error }, { status: 400 });
    (updates as Record<string, unknown>)[camp] = r;
  }

  if (body.email !== undefined) {
    const r = text(body.email, 200, 'Correu');
    if (r !== null && typeof r === 'object') return NextResponse.json({ error: r.error }, { status: 400 });
    if (r !== null && !EMAIL.test(r)) return NextResponse.json({ error: 'Correu no vàlid' }, { status: 400 });
    updates.email = r;
  }

  if (Object.keys(updates).length === 0) return NextResponse.json({ error: 'No hi ha res a desar' }, { status: 400 });

  await db.update(people).set(updates).where(eq(people.id, guard.account.personId));
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
