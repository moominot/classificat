/**
 * Proves de la lògica de trobades (permisos, casos límit) sobre una BD temporal.
 * Executa amb: npx tsx lib/__tests__/meetups.test.ts
 */
import os from 'os';
import path from 'path';
import fs from 'fs';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'trobades-'));
process.env.SUPERADMIN_PASSWORD = 'x';

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.error(`✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
  }
}

async function main() {
  const { db } = await import('../../db');
  const s = await import('../../db/schema');
  const L = await import('../meetups');
  const { DEFAULT_VISIBILITY } = await import('../../db/types');

  const owner = 'acc-owner';
  await db.insert(s.people).values({ id: 'p-own', displayName: 'Owner' });
  await db.insert(s.accounts).values({ id: owner, personId: 'p-own', username: 'own', passwordHash: 'x', role: 'admin' });
  await db.insert(s.tournaments).values({ id: 't1', name: 'T', slug: 't1', ownerId: owner, visibility: DEFAULT_VISIBILITY });
  await db.insert(s.tournaments).values({ id: 't2', name: 'T2', slug: 't2', ownerId: owner, visibility: DEFAULT_VISIBILITY });
  await db.insert(s.phases).values({
    id: 'ph', tournamentId: 't1', order: 1, name: 'F', method: 'swiss', config: {}, scoring: {}, startRound: 1, endRound: 3,
  } as never);

  const names = ['Èlia', 'Zoe', 'Àlex', 'Berta', 'Oriol'];
  for (const [i, n] of names.entries()) {
    await db.insert(s.people).values({ id: `p${i}`, displayName: n });
    await db.insert(s.entries).values({ id: `e${i}`, tournamentId: 't1', personId: `p${i}` });
  }
  await db.insert(s.people).values({ id: 'px', displayName: 'Altre' });
  await db.insert(s.entries).values({ id: 'ex', tournamentId: 't2', personId: 'px' });

  await db.insert(s.rounds).values({ id: 'r1', tournamentId: 't1', phaseId: 'ph', number: 1 });
  await db.insert(s.rounds).values({ id: 'r2', tournamentId: 't1', phaseId: 'ph', number: 2 });
  // r1: e0-e1 (jugada), r2: e0-e2 i e3-e4
  const mk = async (id: string, round: string, table: number, ents: string[], rank: number | null) => {
    await db.insert(s.matches).values({ id, roundId: round, tableNumber: table });
    for (const [i, e] of ents.entries()) {
      await db.insert(s.matchParticipants).values({ id: `${id}-${e}`, matchId: id, entryId: e, seat: i + 1, rank });
    }
  };
  await mk('m1', 'r1', 1, ['e0', 'e1'], 1);
  await mk('m2', 'r2', 1, ['e0', 'e2'], null);
  await mk('m3', 'r2', 2, ['e3', 'e4'], null);
  await mk('m3x', 'r2', 3, ['e1'], null);

  // ─ Flag apagat per defecte
  check('flag apagat', await L.meetupsEnabled('t1'), false);
  check('flag inexistent', await L.meetupsEnabled('nope'), false);

  // ─ Validació d'entrada
  check('sense data', L.parseMeetupInput({}).ok, false);
  check('data dolenta', L.parseMeetupInput({ startsAt: 'xx' }).ok, false);
  check('estat dolent', L.parseMeetupInput({ startsAt: '2026-12-23T19:00:00Z', status: 'x' }).ok, false);
  check('lloc massa llarg', L.parseMeetupInput({ startsAt: '2026-12-23T19:00:00Z', location: 'a'.repeat(201) }).ok, false);
  const ok = L.parseMeetupInput({ startsAt: '2026-12-23T19:00:00Z', location: ' Casal ' });
  check('vàlida', ok.ok && ok.value.location, 'Casal');
  check('títol per defecte', ok.ok && ok.value.title, 'Trobada');
  check('att estat dolent', L.parseAttendanceBody({ status: 'maybe' }).ok, false);
  check('att matchId no text', L.parseAttendanceBody({ status: 'confirmed', matchId: 3 }).ok, false);

  // ─ Una sola trobada (upsert)
  check('cap trobada', await L.getMeetup('t1'), null);
  if (!ok.ok) throw new Error('parse');
  const first = await L.upsertMeetup('t1', ok.value);
  const second = await L.upsertMeetup('t1', { ...ok.value, location: 'Altre' });
  check('upsert manté id', second.id, first.id);
  const mt = (await L.getMeetup('t1'))!;
  check('estat inicial', mt.status, 'draft');
  check('lloc actualitzat', mt.location, 'Altre');

  // ─ Partides previstes
  check('partida d\'altre campionat', (await L.setPlannedMatches('t2', mt.id, ['m2'])).ok, false);
  check('partida inexistent', (await L.setPlannedMatches('t1', mt.id, ['zzz'])).ok, false);
  check('prevista ok', (await L.setPlannedMatches('t1', mt.id, ['m2', 'm3', 'm2'])).ok, true);
  check('sense duplicats', (await L.plannedMatchIds(mt.id)).sort(), ['m2', 'm3']);

  const base = { meetupId: mt.id, tournamentId: 't1', rivalContacted: true, deviceId: 'd1', accountId: null };
  // ─ Assistència: casos límit
  check('jugador d\'altre campionat', (await L.saveAttendance({ ...base, entryId: 'ex', status: 'confirmed', matchId: null, source: 'player' })).ok, false);
  const r1 = await L.saveAttendance({ ...base, entryId: 'e0', status: 'confirmed', matchId: 'm3', source: 'player' });
  check('partida aliena', !r1.ok && r1.status, 400);
  const r2 = await L.saveAttendance({ ...base, entryId: 'e0', status: 'confirmed', matchId: 'm1', source: 'player' });
  check('partida no prevista', !r2.ok && r2.status, 400);
  const r3 = await L.saveAttendance({ ...base, entryId: 'e0', status: 'confirmed', matchId: 'm2', source: 'player' });
  check('confirma amb partida', r3.ok, true);
  const r4 = await L.saveAttendance({ ...base, entryId: 'e1', status: 'declined', matchId: 'm2', source: 'player' });
  check('declinat ignora partida', r4.ok, true);

  let view = await L.buildView('t1', (await L.getMeetup('t1'))!);
  check('ordre alfabètic català', view.attendees.map((a) => a.name), ['Àlex', 'Berta', 'Èlia', 'Oriol', 'Zoe']);
  const e0 = view.attendees.find((a) => a.entryId === 'e0')!;
  check('e0 confirmat', [e0.status, e0.matchId, e0.rivalContacted], ['confirmed', 'm2', true]);
  const e1 = view.attendees.find((a) => a.entryId === 'e1')!;
  check('declinat sense partida', [e1.status, e1.matchId, e1.rivalContacted], ['declined', null, false]);
  check('pendent per defecte', view.attendees.find((a) => a.entryId === 'e4')!.status, 'pending');
  check('partida maybe', view.matches.find((m) => m.matchId === 'm2')!.willPlay, 'maybe');

  // ─ Es jugarà de veritat quan tots dos confirmen aquella partida
  await L.saveAttendance({ ...base, entryId: 'e2', status: 'confirmed', matchId: 'm2', source: 'player' });
  view = await L.buildView('t1', (await L.getMeetup('t1'))!);
  check('partida yes', view.matches.find((m) => m.matchId === 'm2')!.willPlay, 'yes');
  await L.saveAttendance({ ...base, entryId: 'e3', status: 'declined', matchId: null, source: 'player' });
  view = await L.buildView('t1', (await L.getMeetup('t1'))!);
  check('partida no', view.matches.find((m) => m.matchId === 'm3')!.willPlay, 'no');

  // ─ L'admin preval
  check('admin marca', (await L.saveAttendance({ ...base, entryId: 'e2', status: 'declined', matchId: null, source: 'admin' })).ok, true);
  const rr = await L.saveAttendance({ ...base, entryId: 'e2', status: 'confirmed', matchId: 'm2', source: 'player' });
  check('jugador no desfà l\'admin', !rr.ok && rr.status, 409);
  check('admin sí pot canviar', (await L.saveAttendance({ ...base, entryId: 'e2', status: 'confirmed', matchId: 'm2', source: 'admin' })).ok, true);
  await L.clearAttendance(mt.id, 'e2');
  check('jugador pot després de netejar', (await L.saveAttendance({ ...base, entryId: 'e2', status: 'declined', matchId: null, source: 'player' })).ok, true);

  // ─ Treure una partida de la trobada neteja la tria dels jugadors
  await L.setPlannedMatches('t1', mt.id, ['m3']);
  view = await L.buildView('t1', (await L.getMeetup('t1'))!);
  const e0b = view.attendees.find((a) => a.entryId === 'e0')!;
  check('partida treta: manté assistència', [e0b.status, e0b.matchId, e0b.rivalContacted], ['confirmed', null, false]);

  // ─ Partida ja jugada
  await L.setPlannedMatches('t1', mt.id, ['m1', 'm2']);
  const rj = await L.saveAttendance({ ...base, entryId: 'e1', status: 'confirmed', matchId: 'm1', source: 'player' });
  check('partida ja jugada', !rj.ok && rj.status, 409);
  // bye (un sol participant) es pot triar
  await L.setPlannedMatches('t1', mt.id, ['m3x']);
  check('bye', (await L.saveAttendance({ ...base, entryId: 'e1', status: 'confirmed', matchId: 'm3x', source: 'player' })).ok, true);

  // ─ Esborrar la trobada elimina assistències i partides previstes
  check('esborra', await L.deleteMeetup('t1'), true);
  check('esborra de nou', await L.deleteMeetup('t1'), false);
  check('cascada', (await db.select().from(s.meetupAttendance)).length, 0);
  check('cascada partides', (await db.select().from(s.meetupMatches)).length, 0);

  // ─ Contacte: consentiment explícit
  const c = L.canContact;
  check('admin sempre', c({ manages: true, accountRole: 'admin', accountHasEntry: false, targetShares: false }), true);
  check('user inscrit sense consentiment', c({ manages: false, accountRole: 'user', accountHasEntry: true, targetShares: false }), false);
  check('user inscrit amb consentiment', c({ manages: false, accountRole: 'user', accountHasEntry: true, targetShares: true }), true);
  check('user no inscrit encara que comparteixi', c({ manages: false, accountRole: 'user', accountHasEntry: false, targetShares: true }), false);
  check('convidat encara que comparteixi', c({ manages: false, accountRole: null, accountHasEntry: false, targetShares: true }), false);
  check('dispositiu «Sóc jo» encara que comparteixi', c({ manages: false, accountRole: null, accountHasEntry: true, targetShares: true }), false);
  check('el propi', c({ manages: false, accountRole: 'user', accountHasEntry: true, targetShares: false, isSelf: true }), true);

  const { eq: eqd } = await import('drizzle-orm');
  await db.update(s.people).set({ phone: '+34 612 345 678' }).where(eqd(s.people.id, 'p0'));
  check('telèfon normalitzat', (await L.contactOfEntry('t1', 'e0'))?.phone, '+34612345678');
  check('per defecte no comparteix', (await L.contactOfEntry('t1', 'e0'))?.shares, false);
  check('sense telèfon', (await L.contactOfEntry('t1', 'e1'))?.phone, null);
  check('entrada d\'altre campionat', await L.contactOfEntry('t1', 'ex'), undefined);
  check('contactables per defecte: ningú', [...(await L.contactableEntryIds('t1', ['e0', 'e1']))], []);
  await db.update(s.people).set({ shareContact: true }).where(eqd(s.people.id, 'p0'));
  await db.update(s.people).set({ shareContact: true }).where(eqd(s.people.id, 'p1')); // comparteix però sense telèfon
  check('contactables: només amb consentiment i telèfon', [...(await L.contactableEntryIds('t1', ['e0', 'e1']))], ['e0']);
  check('contactables buit', [...(await L.contactableEntryIds('t1', []))], []);
  await db.update(s.people).set({ phone: '612345678' }).where(eqd(s.people.id, 'p0'));
  check('telèfon antic sense prefix', (await L.contactOfEntry('t1', 'e0'))?.phone, null);
  check('telèfon invàlid no és contactable', [...(await L.contactableEntryIds('t1', ['e0']))], []);

  if (failed) process.exit(1);
  console.log('meetups: ok');
}
main().catch((e) => { console.error(e); process.exit(1); });
