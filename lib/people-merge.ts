import { and, desc, eq, inArray } from 'drizzle-orm';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import {
  accounts,
  entries,
  invitations,
  matchParticipants,
  people,
  personMerges,
  registrationRequests,
  tournaments,
} from '@/db/schema';
import type { MergeUndoPayload } from '@/db/schema';
import { normalitzaNom } from '@/lib/people-match';

/**
 * Fusió de persones duplicades (docs/pla-rols.md §14.3 i §14.6).
 *
 * Només **reapunta** (entrades, compte, invitacions, sol·licituds) cap a la
 * persona destí i esborra l'origen; no toca cap resultat. Es desa què s'ha
 * mogut per poder **desfer-ho**. Mai és automàtica: la decisió és d'una persona.
 */

type Person = typeof people.$inferSelect;

/** Camps que la persona destí pot heretar de l'origen si no els té. */
const CAMPS_HEREDABLES = ['alias', 'fullName', 'photoUrl', 'club', 'rating', 'barrufNumero', 'phone', 'email'] as const;

export interface ResumPersona {
  id: string;
  displayName: string;
  club: string | null;
  barrufNumero: number | null;
  hasAccount: boolean;
  entries: { entryId: string; tournamentId: string; tournament: string; matches: number }[];
}

export interface PrevisioFusio {
  source: ResumPersona;
  target: ResumPersona;
  /** Motius pels quals NO es pot fusionar. */
  conflicts: string[];
  /** Camps que el destí heretarà de l'origen. */
  inherits: (typeof CAMPS_HEREDABLES)[number][];
}

async function resum(person: Person): Promise<ResumPersona> {
  const rows = await db
    .select({ entryId: entries.id, tournamentId: entries.tournamentId, tournament: tournaments.name })
    .from(entries)
    .innerJoin(tournaments, eq(tournaments.id, entries.tournamentId))
    .where(eq(entries.personId, person.id));
  const counts = rows.length
    ? await db
        .select({ entryId: matchParticipants.entryId })
        .from(matchParticipants)
        .where(inArray(matchParticipants.entryId, rows.map((r) => r.entryId)))
    : [];
  const [account] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.personId, person.id));
  return {
    id: person.id,
    displayName: person.displayName,
    club: person.club,
    barrufNumero: person.barrufNumero,
    hasAccount: !!account,
    entries: rows.map((r) => ({ ...r, matches: counts.filter((c) => c.entryId === r.entryId).length })),
  };
}

export async function previewMerge(sourceId: string, targetId: string): Promise<PrevisioFusio | { error: string; status: number }> {
  if (sourceId === targetId) return { error: 'Cal triar dues persones diferents', status: 400 };
  const [source] = await db.select().from(people).where(eq(people.id, sourceId));
  const [target] = await db.select().from(people).where(eq(people.id, targetId));
  if (!source || !target) return { error: 'Persona no trobada', status: 404 };

  const [s, t] = await Promise.all([resum(source), resum(target)]);
  const conflicts: string[] = [];
  if (s.hasAccount && t.hasAccount) conflicts.push('Les dues persones tenen compte: no es poden fusionar.');
  const comuns = s.entries.filter((e) => t.entries.some((x) => x.tournamentId === e.tournamentId));
  for (const c of comuns) conflicts.push(`Les dues són a la competició «${c.tournament}»: cal treure'n una abans.`);
  if (source.barrufNumero !== null && target.barrufNumero !== null && source.barrufNumero !== target.barrufNumero) {
    conflicts.push(`Tenen números BARRUF diferents (#${source.barrufNumero} i #${target.barrufNumero}).`);
  }

  const inherits = CAMPS_HEREDABLES.filter((c) => target[c] === null && source[c] !== null);
  return { source: s, target: t, conflicts, inherits };
}

export type ResultatFusio = { ok: true; mergeId: string } | { ok: false; error: string; status: number };

export async function mergePeople(sourceId: string, targetId: string, performedBy: string): Promise<ResultatFusio> {
  const prev = await previewMerge(sourceId, targetId);
  if ('error' in prev) return { ok: false, error: prev.error, status: prev.status };
  if (prev.conflicts.length > 0) return { ok: false, error: prev.conflicts.join(' '), status: 409 };

  const [source] = await db.select().from(people).where(eq(people.id, sourceId));
  const [target] = await db.select().from(people).where(eq(people.id, targetId));

  const mergeId = uuid();
  db.transaction((tx) => {
    const entryIds = tx.select({ id: entries.id }).from(entries).where(eq(entries.personId, sourceId)).all().map((r) => r.id);
    const accountIds = tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.personId, sourceId)).all().map((r) => r.id);
    const invitationIds = tx.select({ id: invitations.id }).from(invitations).where(eq(invitations.personId, sourceId)).all().map((r) => r.id);
    const requestIds = tx.select({ id: registrationRequests.id }).from(registrationRequests).where(eq(registrationRequests.personId, sourceId)).all().map((r) => r.id);

    // El destí hereta el que no té. Si el compte de l'origen se'n va al destí, el consentiment de contacte el segueix.
    const heretat: Partial<Person> = {};
    const abans: Partial<Person> = {};
    for (const c of prev.inherits) {
      (heretat as Record<string, unknown>)[c] = source[c];
      (abans as Record<string, unknown>)[c] = target[c];
    }
    if (accountIds.length > 0 && source.shareContact !== target.shareContact) {
      heretat.shareContact = source.shareContact;
      abans.shareContact = target.shareContact;
    }

    // Esborrem primer l'origen perquè el número BARRUF (únic en la pràctica) quedi lliure per al destí.
    tx.update(entries).set({ personId: targetId }).where(eq(entries.personId, sourceId)).run();
    tx.update(accounts).set({ personId: targetId }).where(eq(accounts.personId, sourceId)).run();
    tx.update(invitations).set({ personId: targetId }).where(eq(invitations.personId, sourceId)).run();
    tx.update(registrationRequests).set({ personId: targetId }).where(eq(registrationRequests.personId, sourceId)).run();
    tx.delete(people).where(eq(people.id, sourceId)).run();
    if (Object.keys(heretat).length > 0) tx.update(people).set(heretat).where(eq(people.id, targetId)).run();

    const undoPayload: MergeUndoPayload = { entryIds, sourceSnapshot: source, accountIds, invitationIds, requestIds, targetBefore: abans };
    tx.insert(personMerges).values({ id: mergeId, sourcePersonId: sourceId, targetPersonId: targetId, performedBy, undoPayload }).run();
  });
  return { ok: true, mergeId };
}

export type ResultatDesfer = { ok: true } | { ok: false; error: string; status: number };

export async function undoMerge(mergeId: string): Promise<ResultatDesfer> {
  const [m] = await db.select().from(personMerges).where(eq(personMerges.id, mergeId));
  if (!m) return { ok: false, error: 'Fusió no trobada', status: 404 };
  if (m.undoneAt) return { ok: false, error: 'Aquesta fusió ja s’ha desfet', status: 409 };
  const u = m.undoPayload;
  if (!u.sourceSnapshot) return { ok: false, error: 'Aquesta fusió no es pot desfer (format antic)', status: 409 };

  const [target] = await db.select().from(people).where(eq(people.id, m.targetPersonId));
  if (!target) return { ok: false, error: 'La persona destí ja no existeix', status: 409 };
  const [torna] = await db.select({ id: people.id }).from(people).where(eq(people.id, m.sourcePersonId));
  if (torna) return { ok: false, error: 'La persona origen ja existeix', status: 409 };

  const snap = u.sourceSnapshot as Person;
  db.transaction((tx) => {
    // Restaura el destí abans de tornar a crear l'origen (perquè el número BARRUF no col·lideixi).
    if (u.targetBefore && Object.keys(u.targetBefore).length > 0) {
      tx.update(people).set(u.targetBefore).where(eq(people.id, m.targetPersonId)).run();
    }
    tx.insert(people).values({ ...snap, createdAt: new Date(snap.createdAt) }).run();
    if (u.entryIds.length) tx.update(entries).set({ personId: m.sourcePersonId }).where(and(inArray(entries.id, u.entryIds), eq(entries.personId, m.targetPersonId))).run();
    if (u.accountIds?.length) tx.update(accounts).set({ personId: m.sourcePersonId }).where(and(inArray(accounts.id, u.accountIds!), eq(accounts.personId, m.targetPersonId))).run();
    if (u.invitationIds?.length) tx.update(invitations).set({ personId: m.sourcePersonId }).where(and(inArray(invitations.id, u.invitationIds!), eq(invitations.personId, m.targetPersonId))).run();
    if (u.requestIds?.length) tx.update(registrationRequests).set({ personId: m.sourcePersonId }).where(and(inArray(registrationRequests.id, u.requestIds!), eq(registrationRequests.personId, m.targetPersonId))).run();
    tx.update(personMerges).set({ undoneAt: new Date() }).where(eq(personMerges.id, mergeId)).run();
  });
  return { ok: true };
}

export async function mergeHistory(limit = 30) {
  const rows = await db.select().from(personMerges).orderBy(desc(personMerges.performedAt)).limit(limit);
  const admins = await db.select({ id: accounts.id, name: people.displayName }).from(accounts).innerJoin(people, eq(people.id, accounts.personId));
  const nameOf = new Map(admins.map((a) => [a.id, a.name]));
  const targets = rows.length
    ? await db.select({ id: people.id, name: people.displayName }).from(people).where(inArray(people.id, rows.map((r) => r.targetPersonId)))
    : [];
  return rows.map((r) => ({
    id: r.id,
    source: r.undoPayload.sourceSnapshot?.displayName ?? '(desconegut)',
    target: targets.find((t) => t.id === r.targetPersonId)?.name ?? '(esborrada)',
    entries: r.undoPayload.entryIds.length,
    by: nameOf.get(r.performedBy) ?? '—',
    at: r.performedAt.toISOString(),
    undone: r.undoneAt !== null,
  }));
}

export interface GrupDuplicats {
  motiu: 'barruf' | 'nom';
  clau: string;
  persones: { id: string; displayName: string; club: string | null; barrufNumero: number | null; hasAccount: boolean; entries: number }[];
}

/** Possibles duplicats: mateix número BARRUF o mateix nom (sense accents ni majúscules). Només suggereix. */
export async function findDuplicateGroups(): Promise<GrupDuplicats[]> {
  const all = await db
    .select({ id: people.id, displayName: people.displayName, club: people.club, barrufNumero: people.barrufNumero, accountId: accounts.id })
    .from(people)
    .leftJoin(accounts, eq(accounts.personId, people.id));
  const counts = await db.select({ personId: entries.personId }).from(entries);
  const nEntries = new Map<string, number>();
  for (const c of counts) nEntries.set(c.personId, (nEntries.get(c.personId) ?? 0) + 1);

  const fmt = (p: (typeof all)[number]) => ({
    id: p.id, displayName: p.displayName, club: p.club, barrufNumero: p.barrufNumero, hasAccount: p.accountId !== null, entries: nEntries.get(p.id) ?? 0,
  });
  const grups: GrupDuplicats[] = [];
  const perBarruf = new Map<number, typeof all>();
  const perNom = new Map<string, typeof all>();
  for (const p of all) {
    if (p.barrufNumero !== null) perBarruf.set(p.barrufNumero, [...(perBarruf.get(p.barrufNumero) ?? []), p]);
    const k = normalitzaNom(p.displayName);
    if (k) perNom.set(k, [...(perNom.get(k) ?? []), p]);
  }
  const jaVistos = new Set<string>();
  for (const [n, ps] of perBarruf) {
    if (ps.length > 1) { grups.push({ motiu: 'barruf', clau: `BARRUF #${n}`, persones: ps.map(fmt) }); ps.forEach((p) => jaVistos.add(p.id)); }
  }
  for (const [k, ps] of perNom) {
    if (ps.length > 1 && !ps.every((p) => jaVistos.has(p.id))) grups.push({ motiu: 'nom', clau: ps[0].displayName, persones: ps.map(fmt) });
  }
  return grups;
}
