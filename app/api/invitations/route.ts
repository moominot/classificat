import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import { accountRequests, accounts, invitations, people } from '@/db/schema';
import { hashPassword } from '@/lib/auth';
import { getSession, requireRole } from '@/lib/authz';
import { clauClient, permet } from '@/lib/rate-limit';

/**
 * Invitacions (docs/pla-rols.md §14.2).
 *
 * És l'única via per crear un compte: no hi ha auto-registre. La persona ja
 * existeix al registre —l'admin l'ha donada d'alta en silenci—, així que en
 * acceptar la invitació el jugador es troba tot el seu historial fet.
 */
export async function POST(req: Request) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  const { personId, tournamentId, expiresInDays } = body;

  if (!personId) return NextResponse.json({ error: 'Cal personId' }, { status: 400 });

  const [person] = await db.select().from(people).where(eq(people.id, personId));
  if (!person) return NextResponse.json({ error: 'Persona no trobada' }, { status: 404 });

  const [existingAccount] = await db.select().from(accounts).where(eq(accounts.personId, personId));
  if (existingAccount) {
    return NextResponse.json({ error: 'Aquesta persona ja té compte' }, { status: 409 });
  }

  const days = Number(expiresInDays) > 0 ? Number(expiresInDays) : 30;
  const invitation = {
    id: uuid(),
    token: randomBytes(24).toString('base64url'),
    personId,
    tournamentId: tournamentId ?? null,
    createdBy: guard.account.id,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    acceptedAt: null,
  };

  await db.insert(invitations).values(invitation);

  return NextResponse.json(
    { id: invitation.id, token: invitation.token, expiresAt: invitation.expiresAt },
    { status: 201 }
  );
}

/**
 * GET ?token= — Comprova una invitació sense gastar-la: de qui és (el nom) i si
 * encara val. El token és el secret; sense ell no es diu res.
 */
export async function GET(req: Request) {
  if (!permet(`invitacio-info:${clauClient(req)}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Massa intents' }, { status: 429 });
  }
  const token = new URL(req.url).searchParams.get('token');
  if (!token) return NextResponse.json({ valid: false, reason: 'invalid' }, { status: 404 });

  const [row] = await db
    .select({ acceptedAt: invitations.acceptedAt, expiresAt: invitations.expiresAt, displayName: people.displayName })
    .from(invitations)
    .innerJoin(people, eq(people.id, invitations.personId))
    .where(eq(invitations.token, token));
  if (!row) return NextResponse.json({ valid: false, reason: 'invalid' }, { status: 404 });
  if (row.acceptedAt) return NextResponse.json({ valid: false, reason: 'used' }, { status: 409 });
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return NextResponse.json({ valid: false, reason: 'expired' }, { status: 409 });
  return NextResponse.json({ valid: true, displayName: row.displayName }, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * PUT — Accepta una invitació i crea el compte.
 *
 * Ruta oberta a propòsit: qui la fa servir encara no té compte. El token d'un
 * sol ús és el que autoritza.
 */
export async function PUT(req: Request) {
  if (!permet(`invitacio-accepta:${clauClient(req)}`, 15, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Massa intents: torna-ho a provar d’aquí una estona' }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const { token, username, password } = body;

  if (!token || !username || !password) {
    return NextResponse.json({ error: 'Cal token, usuari i contrasenya' }, { status: 400 });
  }
  if (typeof password !== 'string' || password.length < 6) {
    return NextResponse.json(
      { error: 'La contrasenya ha de tenir com a mínim 6 caràcters' },
      { status: 400 }
    );
  }

  const [invitation] = await db.select().from(invitations).where(eq(invitations.token, token));
  if (!invitation) return NextResponse.json({ error: 'Invitació no vàlida' }, { status: 404 });
  if (invitation.acceptedAt) {
    return NextResponse.json({ error: 'Aquesta invitació ja s\'ha fet servir' }, { status: 409 });
  }
  if (invitation.expiresAt && invitation.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: 'Aquesta invitació ha caducat' }, { status: 409 });
  }

  const nomUsuari = String(username).trim();
  if (nomUsuari.length < 3 || nomUsuari.length > 40 || /\s/.test(nomUsuari)) {
    return NextResponse.json({ error: 'L’usuari ha de tenir entre 3 i 40 caràcters, sense espais' }, { status: 400 });
  }

  const taken = await db.select().from(accounts).where(eq(accounts.username, nomUsuari));
  if (taken.length > 0) {
    return NextResponse.json({ error: 'Aquest nom d\'usuari ja existeix' }, { status: 409 });
  }

  const account = {
    id: uuid(),
    personId: invitation.personId,
    username: nomUsuari,
    passwordHash: hashPassword(password),
    role: 'user' as const,
    isActive: true,
    preferences: {},
    createdAt: new Date(),
  };

  await db.insert(accounts).values(account);
  await db
    .update(invitations)
    .set({ acceptedAt: new Date() })
    .where(eq(invitations.id, invitation.id));

  // Si venia d'una sol·licitud de compte, queda enllestida.
  await db
    .update(accountRequests)
    .set({ status: 'completed' })
    .where(eq(accountRequests.invitationId, invitation.id));

  // Entra directament amb el compte acabat de crear.
  const session = await getSession();
  session.accountId = account.id;
  session.personId = account.personId;
  session.role = account.role;
  const [persona] = await db.select({ n: people.displayName }).from(people).where(eq(people.id, account.personId));
  session.displayName = persona?.n ?? nomUsuari;
  await session.save();

  return NextResponse.json({ ok: true, tournamentId: invitation.tournamentId }, { status: 201 });
}
