import { and, asc, eq, inArray } from 'drizzle-orm';
import { v4 as uuid } from 'uuid';
import { db } from '@/db';
import {
  entries,
  matchParticipants,
  matches,
  meetupAttendance,
  meetupMatches,
  meetups,
  people,
  rounds,
  tournaments,
} from '@/db/schema';
import type { AttendanceStatus, MeetupStatus, PresenceSource } from '@/db/types';
import { normalizePhone } from '@/lib/phone';

/**
 * Trobades: mòdul opcional (`tournaments.meetups_enabled`) per a lligues amb
 * jornades presencials. Va a part de la presència de ronda (`lib/presence.ts`):
 * mateix patró (identitat declarada, el que marca l'admin preval), altres taules.
 *
 * Hi ha una sola trobada per competició («la propera»). Els jugadors només la
 * veuen quan l'admin l'ha confirmada.
 */

export type MeetupRow = typeof meetups.$inferSelect;

export async function meetupsEnabled(tournamentId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: tournaments.meetupsEnabled })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId));
  return row?.on ?? false;
}

export async function getMeetup(tournamentId: string): Promise<MeetupRow | null> {
  const [row] = await db.select().from(meetups).where(eq(meetups.tournamentId, tournamentId));
  return row ?? null;
}

// ─── Validació de la trobada ──────────────────────────────────────────────────

export interface MeetupInput {
  title: string;
  startsAt: Date;
  location: string | null;
  description: string | null;
  status: MeetupStatus;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseMeetupInput(body: unknown): Parsed<MeetupInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = typeof b.title === 'string' && b.title.trim() ? b.title.trim() : 'Trobada';
  if (title.length > 100) return { ok: false, error: 'El títol és massa llarg' };
  if (typeof b.startsAt !== 'string' || !b.startsAt) return { ok: false, error: 'Cal indicar el dia i l’hora' };
  const startsAt = new Date(b.startsAt);
  if (Number.isNaN(+startsAt)) return { ok: false, error: 'Data no vàlida' };
  const text = (v: unknown, max: number, nom: string): Parsed<string | null> => {
    if (v === undefined || v === null || v === '') return { ok: true, value: null };
    if (typeof v !== 'string') return { ok: false, error: `${nom} no vàlid` };
    if (v.trim().length > max) return { ok: false, error: `${nom} massa llarg` };
    return { ok: true, value: v.trim() || null };
  };
  const location = text(b.location, 200, 'Lloc');
  if (!location.ok) return location;
  const description = text(b.description, 1000, 'Descripció');
  if (!description.ok) return description;
  const status = b.status ?? 'draft';
  if (status !== 'draft' && status !== 'confirmed') return { ok: false, error: 'Estat no vàlid' };
  return { ok: true, value: { title, startsAt, location: location.value, description: description.value, status } };
}

/** Crea o actualitza l'única trobada de la competició. */
export async function upsertMeetup(tournamentId: string, input: MeetupInput): Promise<MeetupRow> {
  const existing = await getMeetup(tournamentId);
  if (existing) {
    await db.update(meetups).set(input).where(eq(meetups.id, existing.id));
    return { ...existing, ...input };
  }
  const row: MeetupRow = { id: uuid(), tournamentId, roundId: null, ...input };
  await db.insert(meetups).values(row);
  return row;
}

export async function deleteMeetup(tournamentId: string): Promise<boolean> {
  const existing = await getMeetup(tournamentId);
  if (!existing) return false;
  await db.delete(meetups).where(eq(meetups.id, existing.id));
  return true;
}

// ─── Partides previstes ───────────────────────────────────────────────────────

export interface MatchInfo {
  matchId: string;
  roundNumber: number;
  tableNumber: number;
  played: boolean;
  players: { entryId: string; name: string }[];
}

/** Partides del campionat (opcionalment només alguns ids), amb jugadors i si ja tenen resultat. */
export async function loadMatches(tournamentId: string, only?: string[]): Promise<MatchInfo[]> {
  if (only && only.length === 0) return [];
  const rows = await db
    .select({
      matchId: matches.id,
      roundNumber: rounds.number,
      tableNumber: matches.tableNumber,
      entryId: matchParticipants.entryId,
      name: people.displayName,
      rank: matchParticipants.rank,
      seat: matchParticipants.seat,
    })
    .from(matches)
    .innerJoin(rounds, eq(rounds.id, matches.roundId))
    .innerJoin(matchParticipants, eq(matchParticipants.matchId, matches.id))
    .innerJoin(entries, eq(entries.id, matchParticipants.entryId))
    .innerJoin(people, eq(people.id, entries.personId))
    .where(
      and(eq(rounds.tournamentId, tournamentId), only ? inArray(matches.id, only) : undefined)
    )
    .orderBy(asc(rounds.number), asc(matches.tableNumber), asc(matchParticipants.seat));
  const byId = new Map<string, MatchInfo>();
  for (const r of rows) {
    let m = byId.get(r.matchId);
    if (!m) {
      m = { matchId: r.matchId, roundNumber: r.roundNumber, tableNumber: r.tableNumber, played: true, players: [] };
      byId.set(r.matchId, m);
    }
    m.players.push({ entryId: r.entryId, name: r.name });
    if (r.rank === null) m.played = false;
  }
  return [...byId.values()];
}

export async function plannedMatchIds(meetupId: string): Promise<string[]> {
  const rows = await db
    .select({ id: meetupMatches.matchId })
    .from(meetupMatches)
    .where(eq(meetupMatches.meetupId, meetupId));
  return rows.map((r) => r.id);
}

/**
 * Substitueix les partides previstes. Totes han de ser del campionat; les
 * marques d'assistència que apuntaven a una partida eliminada perden la
 * partida (però no l'assistència).
 */
export async function setPlannedMatches(
  tournamentId: string,
  meetupId: string,
  matchIds: string[]
): Promise<Parsed<number>> {
  const ids = [...new Set(matchIds)];
  if (ids.length > 0) {
    const found = await loadMatches(tournamentId, ids);
    if (found.length !== ids.length) return { ok: false, error: 'Alguna partida no és d’aquest campionat' };
  }
  db.transaction((tx) => {
    tx.delete(meetupMatches).where(eq(meetupMatches.meetupId, meetupId)).run();
    if (ids.length > 0) {
      tx.insert(meetupMatches).values(ids.map((matchId) => ({ meetupId, matchId }))).run();
    }
    const stale = tx.select({ entryId: meetupAttendance.entryId, matchId: meetupAttendance.matchId })
      .from(meetupAttendance).where(eq(meetupAttendance.meetupId, meetupId)).all()
      .filter((a) => a.matchId && !ids.includes(a.matchId));
    for (const a of stale) {
      tx.update(meetupAttendance)
        .set({ matchId: null, rivalContacted: false })
        .where(and(eq(meetupAttendance.meetupId, meetupId), eq(meetupAttendance.entryId, a.entryId)))
        .run();
    }
  });
  return { ok: true, value: ids.length };
}

// ─── Assistència ──────────────────────────────────────────────────────────────

export interface AttendanceInput {
  meetupId: string;
  tournamentId: string;
  entryId: string;
  status: AttendanceStatus;
  matchId: string | null;
  rivalContacted: boolean;
  source: PresenceSource;
  deviceId: string | null;
  accountId: string | null;
}

export function parseAttendanceBody(body: unknown): Parsed<{
  status: AttendanceStatus;
  matchId: string | null;
  rivalContacted: boolean;
  entryId: string | null;
}> {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.status !== 'confirmed' && b.status !== 'declined' && b.status !== 'pending') {
    return { ok: false, error: 'Estat no vàlid' };
  }
  if (b.matchId !== undefined && b.matchId !== null && typeof b.matchId !== 'string') {
    return { ok: false, error: 'Partida no vàlida' };
  }
  if (b.rivalContacted !== undefined && typeof b.rivalContacted !== 'boolean') {
    return { ok: false, error: 'Valor no vàlid' };
  }
  if (b.entryId !== undefined && b.entryId !== null && typeof b.entryId !== 'string') {
    return { ok: false, error: 'Jugador no vàlid' };
  }
  return {
    ok: true,
    value: {
      status: b.status,
      matchId: (b.matchId as string | null | undefined) ?? null,
      rivalContacted: (b.rivalContacted as boolean | undefined) ?? false,
      entryId: (b.entryId as string | null | undefined) ?? null,
    },
  };
}

export type SaveAttendanceResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

/**
 * Desa l'assistència d'un jugador. El que marca l'admin **mana**: un jugador
 * no el pot desfer (409). La partida ha de ser una de les previstes i el
 * jugador n'ha de ser participant; si no ve, se n'esborra la partida.
 */
export async function saveAttendance(a: AttendanceInput): Promise<SaveAttendanceResult> {
  const [entry] = await db
    .select({ id: entries.id })
    .from(entries)
    .where(and(eq(entries.id, a.entryId), eq(entries.tournamentId, a.tournamentId)));
  if (!entry) return { ok: false, status: 404, error: 'Jugador no trobat' };

  let matchId = a.status === 'confirmed' ? a.matchId : null;
  const rivalContacted = a.status === 'confirmed' && matchId ? a.rivalContacted : false;
  if (matchId) {
    const planned = await plannedMatchIds(a.meetupId);
    if (!planned.includes(matchId)) {
      return { ok: false, status: 400, error: 'Aquesta partida no és de la trobada' };
    }
    const [info] = await loadMatches(a.tournamentId, [matchId]);
    if (!info || !info.players.some((p) => p.entryId === a.entryId)) {
      return { ok: false, status: 400, error: 'No ets participant d’aquesta partida' };
    }
    if (info.played) return { ok: false, status: 409, error: 'Aquesta partida ja s’ha jugat' };
  } else {
    matchId = null;
  }

  const [existing] = await db
    .select({ source: meetupAttendance.source })
    .from(meetupAttendance)
    .where(and(eq(meetupAttendance.meetupId, a.meetupId), eq(meetupAttendance.entryId, a.entryId)));
  if (existing?.source === 'admin' && a.source !== 'admin') {
    return { ok: false, status: 409, error: 'L’organitzador ja ha marcat aquest jugador' };
  }

  const values = {
    meetupId: a.meetupId,
    entryId: a.entryId,
    status: a.status,
    source: a.source,
    matchId,
    rivalContacted,
    deviceId: a.deviceId,
    accountId: a.accountId,
    updatedAt: new Date(),
  };
  await db
    .insert(meetupAttendance)
    .values(values)
    .onConflictDoUpdate({ target: [meetupAttendance.meetupId, meetupAttendance.entryId], set: values });
  return { ok: true };
}

/** L'admin treu la seva marca: el jugador torna a pendent (sense fila). */
export async function clearAttendance(meetupId: string, entryId: string) {
  await db
    .delete(meetupAttendance)
    .where(and(eq(meetupAttendance.meetupId, meetupId), eq(meetupAttendance.entryId, entryId)));
}

// ─── Vista ────────────────────────────────────────────────────────────────────

export interface MeetupView {
  meetup: { id: string; title: string; startsAt: string; location: string | null; description: string | null; status: MeetupStatus };
  matches: (MatchInfo & { willPlay: 'yes' | 'maybe' | 'no' })[];
  attendees: {
    entryId: string;
    name: string;
    status: AttendanceStatus;
    source: PresenceSource;
    matchId: string | null;
    rivalContacted: boolean;
  }[];
}

/**
 * Tots els jugadors actius amb el seu estat (pendent si no hi ha fila), per
 * ordre alfabètic català, i les partides previstes amb si es jugaran de veritat:
 * «yes» si tots els participants han confirmat aquella partida, «no» si algú
 * ha dit que no ve, «maybe» en la resta.
 */
export async function buildView(tournamentId: string, meetup: MeetupRow): Promise<MeetupView> {
  const planned = await loadMatches(tournamentId, await plannedMatchIds(meetup.id));
  const players = await db
    .select({ entryId: entries.id, name: people.displayName })
    .from(entries)
    .innerJoin(people, eq(people.id, entries.personId))
    .where(and(eq(entries.tournamentId, tournamentId), eq(entries.isActive, true)));
  const rows = await db.select().from(meetupAttendance).where(eq(meetupAttendance.meetupId, meetup.id));
  const byEntry = new Map(rows.map((r) => [r.entryId, r]));

  const attendees = players
    .map((p) => {
      const r = byEntry.get(p.entryId);
      return {
        entryId: p.entryId,
        name: p.name,
        status: (r?.status ?? 'pending') as AttendanceStatus,
        source: (r?.source ?? 'player') as PresenceSource,
        matchId: r?.matchId ?? null,
        rivalContacted: r?.rivalContacted ?? false,
      };
    })
    .sort((x, y) => x.name.localeCompare(y.name, 'ca'));

  const status = new Map(attendees.map((a) => [a.entryId, a]));
  const matchesView = planned.map((m) => {
    const ps = m.players.map((p) => status.get(p.entryId));
    let willPlay: 'yes' | 'maybe' | 'no' = 'maybe';
    if (ps.some((a) => a?.status === 'declined')) willPlay = 'no';
    else if (ps.every((a) => a?.status === 'confirmed' && (a.matchId === m.matchId))) willPlay = 'yes';
    return { ...m, willPlay };
  });

  return {
    meetup: {
      id: meetup.id,
      title: meetup.title,
      startsAt: meetup.startsAt.toISOString(),
      location: meetup.location,
      description: meetup.description,
      status: meetup.status,
    },
    matches: matchesView,
    attendees,
  };
}

// ─── Telèfon ──────────────────────────────────────────────────────────────────

/**
 * Qui pot contactar un jugador.
 *
 * - Qui gestiona el campionat: sí (és qui té les dades i organitza).
 * - Un jugador amb **compte** (rol `user`) inscrit al campionat: només si
 *   l'altre ho ha **autoritzat** (`people.share_contact`, per defecte no).
 * - Convidats i dispositius amb «Sóc jo» (sense compte): mai.
 */
export function canContact(opts: {
  manages: boolean;
  accountRole: string | null;
  accountHasEntry: boolean;
  targetShares: boolean;
  isSelf?: boolean;
}): boolean {
  if (opts.manages) return true;
  if (opts.accountRole !== 'user' || !opts.accountHasEntry) return false;
  return opts.isSelf === true || opts.targetShares;
}

export async function contactOfEntry(
  tournamentId: string,
  entryId: string
): Promise<{ phone: string | null; shares: boolean } | undefined> {
  const [row] = await db
    .select({ phone: people.phone, shares: people.shareContact })
    .from(entries)
    .innerJoin(people, eq(people.id, entries.personId))
    .where(and(eq(entries.id, entryId), eq(entries.tournamentId, tournamentId)));
  if (!row) return undefined; // jugador inexistent
  const r = normalizePhone(row.phone);
  return { phone: r.ok ? r.value : null, shares: row.shares };
}

/** Entrades d'aquest campionat que es poden contactar (han autoritzat i tenen telèfon vàlid). */
export async function contactableEntryIds(tournamentId: string, entryIds: string[]): Promise<Set<string>> {
  if (entryIds.length === 0) return new Set();
  const rows = await db
    .select({ id: entries.id, phone: people.phone })
    .from(entries)
    .innerJoin(people, eq(people.id, entries.personId))
    .where(and(eq(entries.tournamentId, tournamentId), inArray(entries.id, entryIds), eq(people.shareContact, true)));
  return new Set(rows.filter((r) => { const n = normalizePhone(r.phone); return n.ok && n.value; }).map((r) => r.id));
}
