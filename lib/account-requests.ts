import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import { accountRequests, accounts, entries, entryClaims, invitations, people, tournaments } from '@/db/schema';
import type { AccountRequestStatus } from '@/db/types';

/**
 * Sol·licitud de compte d'un convidat (docs/pla-rols.md §14.2: un compte neix
 * sempre d'una invitació a una persona del registre).
 *
 * La persona surt de la inscripció que aquest dispositiu diu ser («Sóc jo»), que
 * és només declarada: per això mai s'aprova sola. L'organització de la competició
 * verifica qui és pel contacte i, si vol, genera una invitació d'un sol ús.
 */

export const DIES_INVITACIO = 7;

export interface DadesSolicitud {
  contact: string;
  message: string | null;
}

export function validaSolicitud(body: unknown): { ok: true; value: DadesSolicitud & { entryId: string } } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.entryId !== 'string' || !b.entryId) return { ok: false, error: 'Cal triar qui ets' };
  if (typeof b.contact !== 'string') return { ok: false, error: 'Cal un contacte (telèfon o correu)' };
  const contact = b.contact.trim();
  if (contact.length < 3) return { ok: false, error: 'Cal un contacte (telèfon o correu) perquè l’organització et pugui respondre' };
  if (contact.length > 200) return { ok: false, error: 'El contacte és massa llarg' };
  let message: string | null = null;
  if (b.message !== undefined && b.message !== null && b.message !== '') {
    if (typeof b.message !== 'string') return { ok: false, error: 'Missatge no vàlid' };
    message = b.message.trim() || null;
    if (message && message.length > 500) return { ok: false, error: 'El missatge és massa llarg' };
  }
  return { ok: true, value: { entryId: b.entryId, contact, message } };
}

export type ResultatCrear =
  | { ok: true; id: string; existent: boolean }
  | { ok: false; status: number; error: string };

export async function creaSolicitud(deviceId: string | null, d: DadesSolicitud & { entryId: string }): Promise<ResultatCrear> {
  if (!deviceId) return { ok: false, status: 403, error: 'Primer digues qui ets en un campionat («Sóc jo»)' };

  // Cal que aquest dispositiu hagi dit que és aquesta inscripció.
  const [claim] = await db
    .select({ entryId: entries.id, tournamentId: entries.tournamentId, personId: entries.personId })
    .from(entryClaims)
    .innerJoin(entries, eq(entries.id, entryClaims.entryId))
    .where(and(eq(entryClaims.deviceId, deviceId), eq(entryClaims.entryId, d.entryId)));
  if (!claim) return { ok: false, status: 403, error: 'Primer digues qui ets en aquest campionat («Sóc jo»)' };

  const [teCompte] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.personId, claim.personId));
  if (teCompte) return { ok: false, status: 409, error: 'Aquesta persona ja té compte: entra-hi amb el teu usuari' };

  const [oberta] = await db
    .select({ id: accountRequests.id })
    .from(accountRequests)
    .where(and(eq(accountRequests.personId, claim.personId), inArray(accountRequests.status, ['pending', 'approved'])));
  if (oberta) return { ok: true, id: oberta.id, existent: true };

  const id = uuid();
  await db.insert(accountRequests).values({
    id,
    tournamentId: claim.tournamentId,
    personId: claim.personId,
    entryId: claim.entryId,
    deviceId,
    contact: d.contact,
    message: d.message,
    status: 'pending',
    createdAt: new Date(),
  });
  return { ok: true, id, existent: false };
}

/**
 * Sol·licituds obertes d'una competició, per a qui la gestiona. El contacte no
 * hi va per defecte (dades personals amagades): només si es demana expressament.
 */
export async function llistaSolicituds(tournamentId: string, ambContacte = false) {
  const rows = await db
    .select({
      id: accountRequests.id,
      displayName: people.displayName,
      contact: accountRequests.contact,
      message: accountRequests.message,
      status: accountRequests.status,
      createdAt: accountRequests.createdAt,
    })
    .from(accountRequests)
    .innerJoin(people, eq(people.id, accountRequests.personId))
    .where(and(eq(accountRequests.tournamentId, tournamentId), inArray(accountRequests.status, ['pending', 'approved'])))
    .orderBy(desc(accountRequests.createdAt));
  return rows.map(({ contact, ...r }) => ({ ...r, ...(ambContacte ? { contact } : {}), createdAt: r.createdAt.toISOString() }));
}

export type ResultatRevisar =
  | { ok: true; url?: string; expiresAt?: string }
  | { ok: false; status: number; error: string };

/** Crea una invitació d'un sol ús per a la persona d'una sol·licitud. */
async function creaInvitacio(personId: string, tournamentId: string, createdBy: string) {
  const invitation = {
    id: uuid(),
    token: randomBytes(24).toString('base64url'),
    personId,
    tournamentId,
    createdBy,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + DIES_INVITACIO * 24 * 60 * 60 * 1000),
    acceptedAt: null,
  };
  await db.insert(invitations).values(invitation);
  return invitation;
}

export async function revisaSolicitud(
  tournamentId: string,
  requestId: string,
  action: 'approve' | 'regenerate' | 'reject',
  reviewerId: string
): Promise<ResultatRevisar> {
  const [r] = await db
    .select()
    .from(accountRequests)
    .where(and(eq(accountRequests.id, requestId), eq(accountRequests.tournamentId, tournamentId)));
  if (!r) return { ok: false, status: 404, error: 'Sol·licitud no trobada' };

  if (action === 'reject') {
    if (r.status !== 'pending' && r.status !== 'approved') return { ok: false, status: 409, error: 'Aquesta sol·licitud ja està resolta' };
    // Si ja s'havia generat un enllaç, deixa de valer.
    if (r.invitationId) await db.delete(invitations).where(and(eq(invitations.id, r.invitationId), isNull(invitations.acceptedAt)));
    await db.update(accountRequests).set({ status: 'rejected', reviewedBy: reviewerId, reviewedAt: new Date() }).where(eq(accountRequests.id, r.id));
    return { ok: true };
  }

  if (action === 'approve' && r.status !== 'pending') return { ok: false, status: 409, error: 'Aquesta sol·licitud ja està resolta' };
  if (action === 'regenerate' && r.status !== 'approved') return { ok: false, status: 409, error: 'Només es pot tornar a generar l’enllaç d’una sol·licitud aprovada' };

  const [teCompte] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.personId, r.personId));
  if (teCompte) return { ok: false, status: 409, error: 'Aquesta persona ja té compte' };

  // Un sol enllaç viu per sol·licitud: l'anterior (si no s'ha fet servir) s'anul·la.
  if (r.invitationId) {
    const [vella] = await db.select({ acceptedAt: invitations.acceptedAt }).from(invitations).where(eq(invitations.id, r.invitationId));
    if (vella && !vella.acceptedAt) await db.delete(invitations).where(eq(invitations.id, r.invitationId));
  }

  const inv = await creaInvitacio(r.personId, tournamentId, reviewerId);
  await db
    .update(accountRequests)
    .set({ status: 'approved', invitationId: inv.id, reviewedBy: reviewerId, reviewedAt: new Date() })
    .where(eq(accountRequests.id, r.id));
  return { ok: true, url: `/invitacio/${inv.token}`, expiresAt: inv.expiresAt.toISOString() };
}

/** Estat de la sol·licitud d'un dispositiu (per al perfil del convidat). */
export async function estatPerDispositiu(deviceId: string) {
  const claims = await db
    .select({ entryId: entries.id, personId: entries.personId, name: people.displayName, tournament: tournaments.name })
    .from(entryClaims)
    .innerJoin(entries, eq(entries.id, entryClaims.entryId))
    .innerJoin(people, eq(people.id, entries.personId))
    .innerJoin(tournaments, eq(tournaments.id, entries.tournamentId))
    .where(eq(entryClaims.deviceId, deviceId));
  if (claims.length === 0) return [];

  const comptes = await db.select({ personId: accounts.personId }).from(accounts).where(inArray(accounts.personId, claims.map((c) => c.personId)));
  const teCompte = new Set(comptes.map((c) => c.personId));
  const sol = await db
    .select({ personId: accountRequests.personId, status: accountRequests.status })
    .from(accountRequests)
    .where(inArray(accountRequests.personId, claims.map((c) => c.personId)))
    .orderBy(desc(accountRequests.createdAt));
  const estat = new Map<string, AccountRequestStatus>();
  for (const s of sol) if (!estat.has(s.personId)) estat.set(s.personId, s.status);

  return claims.map((c) => ({
    entryId: c.entryId,
    name: c.name,
    tournament: c.tournament,
    teCompte: teCompte.has(c.personId),
    solicitud: estat.get(c.personId) ?? null,
  }));
}
