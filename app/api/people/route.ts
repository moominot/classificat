import { normalizePhone } from '@/lib/phone';
import { NextResponse } from 'next/server';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import { accounts, entries, people } from '@/db/schema';
import { requireRole } from '@/lib/authz';

/**
 * El registre de persones (docs/pla-rols.md §14).
 *
 * Qualsevol admin hi pot cercar per vincular algú que ja hi consta d'una altra
 * competició o del club. Les **dades de contacte no es retornen** a la cerca:
 * el nom i el club són prou per identificar la persona, i així el registre no
 * es converteix en una agenda de telèfons oberta (§14.4).
 *
 * Paràmetres: `q` (mínim 2 lletres) i, opcional, `tournamentId` per marcar qui ja hi és inscrit.
 */
export async function GET(req: Request) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const params = new URL(req.url).searchParams;
  const query = (params.get('q') ?? '').trim();
  const tournamentId = params.get('tournamentId');
  if (query.length < 2) return NextResponse.json([]);

  const pattern = `%${query}%`;
  const rows = await db
    .select({
      id: people.id,
      displayName: people.displayName,
      alias: people.alias,
      club: people.club,
      rating: people.rating,
      barrufNumero: people.barrufNumero,
      photoUrl: people.photoUrl,
      accountId: accounts.id,
    })
    .from(people)
    .leftJoin(accounts, eq(accounts.personId, people.id))
    .where(or(like(people.displayName, pattern), like(people.alias, pattern), like(people.club, pattern)))
    .orderBy(people.displayName)
    .limit(20);

  // Amb `tournamentId`, marca qui ja hi és inscrit (per no oferir-ho dues vegades).
  const inscrits = new Set<string>();
  if (tournamentId && rows.length > 0) {
    const ja = await db
      .select({ personId: entries.personId })
      .from(entries)
      .where(and(eq(entries.tournamentId, tournamentId), inArray(entries.personId, rows.map((r) => r.id))));
    for (const e of ja) inscrits.add(e.personId);
  }

  // Només es revela si té compte (no l'usuari ni cap dada de contacte).
  return NextResponse.json(
    rows.map(({ accountId, ...r }) => ({ ...r, hasAccount: accountId !== null, enrolled: inscrits.has(r.id) }))
  );
}

export async function POST(req: Request) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const { displayName, fullName, alias, club, phone, email, rating } = body;

  if (!displayName || typeof displayName !== 'string' || displayName.trim().length === 0) {
    return NextResponse.json({ error: 'Cal un nom' }, { status: 400 });
  }

  const telefon = normalizePhone(phone);
  if (!telefon.ok) return NextResponse.json({ error: telefon.error }, { status: 400 });

  const person = {
    id: uuid(),
    displayName: displayName.trim(),
    fullName: fullName ?? null,
    alias: alias ?? null,
    photoUrl: null,
    club: club ?? null,
    rating: rating ?? null,
    phone: telefon.value,
    email: email ?? null,
    isAnonymized: false,
    createdBy: guard.account.id,
    createdAt: new Date(),
  };

  await db.insert(people).values(person);
  return NextResponse.json(person, { status: 201 });
}
