import { NextResponse } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@/db';
import { people } from '@/db/schema';
import { requireRole } from '@/lib/authz';

type Params = { params: Promise<{ id: string }> };

/**
 * PATCH { barrufNumero: number | null } — Vincula (o desvincula) una persona,
 * que pot tenir compte, amb un jugador del registre del BARRUF.
 *
 * El número BARRUF identifica una sola persona: si ja el té una altra, 409.
 * Només administradors (el registre de persones és compartit entre campionats).
 */
export async function PATCH(req: Request, { params }: Params) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const n = body.barrufNumero;
  if (n !== null && (!Number.isInteger(n) || n < 1)) {
    return NextResponse.json({ error: 'Número BARRUF no vàlid' }, { status: 400 });
  }

  const [person] = await db.select({ id: people.id }).from(people).where(eq(people.id, id));
  if (!person) return NextResponse.json({ error: 'Persona no trobada' }, { status: 404 });

  if (n !== null) {
    const [altra] = await db
      .select({ name: people.displayName })
      .from(people)
      .where(and(eq(people.barrufNumero, n), ne(people.id, id)));
    if (altra) {
      return NextResponse.json({ error: `Aquest jugador BARRUF ja està vinculat a «${altra.name}»` }, { status: 409 });
    }
  }

  await db.update(people).set({ barrufNumero: n }).where(eq(people.id, id));
  return NextResponse.json({ ok: true, barrufNumero: n });
}
