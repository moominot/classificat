import { createHash, randomBytes, randomInt } from 'crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import { accounts, entries, passwordResets, people, recoveryCodes } from '@/db/schema';
import { hashPassword } from '@/lib/auth';
import { canManageTournament, type CurrentAccount } from '@/lib/authz';

/**
 * Recuperació de contrasenya **sense correu** (l'aplicació s'exposa per Internet
 * però no té SMTP). Dues vies:
 *  1. Enllaç d'un sol ús que genera l'organització (caduca en 2 hores) i que fa
 *     arribar a la persona pel seu contacte (p. ex. WhatsApp).
 *  2. Codis de recuperació que el mateix jugador va desar quan va voler.
 * Els tokens i els codis es desen només com a hash: ni una còpia de la base de
 * dades en permet l'ús.
 */

export const HORES_ENLLAC = 2;
export const NUM_CODIS = 8;
const ALFABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // sense 0/O/1/I per evitar confusions

const hash = (s: string) => createHash('sha256').update(s).digest('hex');

const normalitzaCodi = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Un compte actiu. */
async function compteActiu(accountId: string) {
  const [a] = await db
    .select({ id: accounts.id, role: accounts.role, personId: accounts.personId, isActive: accounts.isActive })
    .from(accounts)
    .where(eq(accounts.id, accountId));
  return a && a.isActive ? a : null;
}

/** Fixa la contrasenya nova i anul·la tots els enllaços de recuperació oberts. */
async function fixaContrasenya(accountId: string, password: string) {
  db.transaction((tx) => {
    tx.update(accounts).set({ passwordHash: hashPassword(password) }).where(eq(accounts.id, accountId)).run();
    tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.accountId, accountId), isNull(passwordResets.usedAt))).run();
  });
}

// ─── Enllaç generat per l'organització ────────────────────────────────────────

/**
 * Qui pot generar l'enllaç d'una persona amb compte: el superadmin, o un admin
 * que gestioni una competició on aquesta persona participa. Els comptes
 * d'administrador només els pot recuperar el superadmin.
 */
export async function potRecuperar(qui: CurrentAccount, personId: string): Promise<{ ok: true; accountId: string } | { ok: false; status: number; error: string }> {
  const [compte] = await db.select({ id: accounts.id, role: accounts.role, isActive: accounts.isActive }).from(accounts).where(eq(accounts.personId, personId));
  if (!compte) return { ok: false, status: 404, error: 'Aquesta persona no té compte' };
  if (!compte.isActive) return { ok: false, status: 409, error: 'El compte està desactivat' };
  if (qui.role === 'superadmin') return { ok: true, accountId: compte.id };
  if (compte.role !== 'user') return { ok: false, status: 403, error: 'Els comptes d’administrador els recupera el superadmin' };

  const competicions = await db.select({ t: entries.tournamentId }).from(entries).where(eq(entries.personId, personId));
  for (const c of competicions) if (await canManageTournament(qui, c.t)) return { ok: true, accountId: compte.id };
  return { ok: false, status: 403, error: 'No tens permís per fer això' };
}

export async function creaEnllacRecuperacio(accountId: string, createdBy: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + HORES_ENLLAC * 60 * 60 * 1000);
  db.transaction((tx) => {
    // Un sol enllaç viu per compte.
    tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.accountId, accountId), isNull(passwordResets.usedAt))).run();
    tx.insert(passwordResets).values({ id: uuid(), accountId, tokenHash: hash(token), createdBy, expiresAt }).run();
  });
  return { token, expiresAt };
}

export type InfoToken = { valid: true; displayName: string } | { valid: false; reason: 'invalid' | 'used' | 'expired' };

export async function infoToken(token: string): Promise<InfoToken> {
  const [r] = await db
    .select({ usedAt: passwordResets.usedAt, expiresAt: passwordResets.expiresAt, name: people.displayName, active: accounts.isActive })
    .from(passwordResets)
    .innerJoin(accounts, eq(accounts.id, passwordResets.accountId))
    .innerJoin(people, eq(people.id, accounts.personId))
    .where(eq(passwordResets.tokenHash, hash(token)));
  if (!r || !r.active) return { valid: false, reason: 'invalid' };
  if (r.usedAt) return { valid: false, reason: 'used' };
  if (r.expiresAt.getTime() < Date.now()) return { valid: false, reason: 'expired' };
  return { valid: true, displayName: r.name };
}

export async function restableixAmbToken(token: string, password: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const [r] = await db
    .select({ id: passwordResets.id, accountId: passwordResets.accountId })
    .from(passwordResets)
    .where(and(eq(passwordResets.tokenHash, hash(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())));
  if (!r || !(await compteActiu(r.accountId))) return { ok: false, status: 409, error: 'Aquest enllaç no és vàlid o ha caducat' };
  await fixaContrasenya(r.accountId, password);
  return { ok: true };
}

// ─── Codis de recuperació del jugador ─────────────────────────────────────────

function nouCodi(): string {
  let c = '';
  for (let i = 0; i < 10; i++) c += ALFABET[randomInt(ALFABET.length)];
  return `${c.slice(0, 5)}-${c.slice(5)}`;
}

/** Genera codis nous (els anteriors deixen de valer). Es retornen només ara. */
export async function generaCodis(accountId: string): Promise<string[]> {
  const codis = Array.from({ length: NUM_CODIS }, nouCodi);
  db.transaction((tx) => {
    tx.delete(recoveryCodes).where(eq(recoveryCodes.accountId, accountId)).run();
    tx.insert(recoveryCodes).values(codis.map((c) => ({ id: uuid(), accountId, codeHash: hash(normalitzaCodi(c)) }))).run();
  });
  return codis;
}

export async function codisRestants(accountId: string): Promise<number> {
  const rows = await db.select({ id: recoveryCodes.id }).from(recoveryCodes).where(and(eq(recoveryCodes.accountId, accountId), isNull(recoveryCodes.usedAt)));
  return rows.length;
}

/** Contrasenya nova amb usuari + un codi de recuperació (cada codi serveix un sol cop). */
export async function restableixAmbCodi(username: string, codi: string, password: string): Promise<{ ok: true } | { ok: false }> {
  const [compte] = await db.select({ id: accounts.id, isActive: accounts.isActive }).from(accounts).where(eq(accounts.username, username.trim()));
  const h = hash(normalitzaCodi(codi));
  if (!compte || !compte.isActive) return { ok: false };
  const [fila] = await db
    .select({ id: recoveryCodes.id })
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.accountId, compte.id), eq(recoveryCodes.codeHash, h), isNull(recoveryCodes.usedAt)));
  if (!fila) return { ok: false };
  await db.update(recoveryCodes).set({ usedAt: new Date() }).where(eq(recoveryCodes.id, fila.id));
  await fixaContrasenya(compte.id, password);
  return { ok: true };
}
