import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { people } from '@/db/schema';
import { requireAccount } from '@/lib/authz';
import { normalizePhone } from '@/lib/phone';

/**
 * El contacte **propi** i el consentiment per compartir-lo.
 *
 * Només el titular del compte (la identitat per dispositiu no és prova
 * suficient: no es pot donar consentiment en nom d'un altre). Per defecte
 * `shareContact` és fals: ningú més que l'organització pot contactar-te.
 */
export async function GET() {
  const guard = await requireAccount();
  if (guard.error) return guard.error;

  const [row] = await db
    .select({ phone: people.phone, shareContact: people.shareContact })
    .from(people)
    .where(eq(people.id, guard.account.personId));
  return NextResponse.json(
    { phone: row?.phone ?? null, shareContact: row?.shareContact ?? false },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/** PUT { shareContact?: boolean, phone?: string | null } — Desa el telèfon propi i/o el consentiment. */
export async function PUT(req: Request) {
  const guard = await requireAccount();
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  if (body.shareContact !== undefined && typeof body.shareContact !== 'boolean') {
    return NextResponse.json({ error: 'Valor no vàlid' }, { status: 400 });
  }
  if (body.shareContact === undefined && body.phone === undefined) {
    return NextResponse.json({ error: 'No hi ha res a desar' }, { status: 400 });
  }

  const [actual] = await db
    .select({ phone: people.phone, shareContact: people.shareContact })
    .from(people)
    .where(eq(people.id, guard.account.personId));
  if (!actual) return NextResponse.json({ error: 'Persona no trobada' }, { status: 404 });

  let phone = actual.phone;
  if (body.phone !== undefined) {
    const r = normalizePhone(body.phone);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    phone = r.value;
  }

  let share = body.shareContact ?? actual.shareContact;
  // Sense telèfon vàlid no hi ha res a compartir: el consentiment decau.
  const valid = normalizePhone(phone);
  const teTelefon = valid.ok && valid.value !== null;
  if (!teTelefon) {
    if (body.shareContact === true) {
      return NextResponse.json({ error: 'Cal desar un telèfon amb prefix internacional per poder compartir-lo' }, { status: 400 });
    }
    share = false;
  }

  await db.update(people).set({ phone, shareContact: share }).where(eq(people.id, guard.account.personId));
  return NextResponse.json({ ok: true, shareContact: share }, { headers: { 'Cache-Control': 'no-store' } });
}
