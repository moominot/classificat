/**
 * Proves HTTP de la fusió de persones (permisos, conflictes, desfer).
 *   DATA_DIR=/tmp/m SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/people-merge-http.test.ts seed
 *   DATA_DIR=/tmp/m SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/people-merge-http.test.ts
 */
export {};
let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); }
}

async function seed() {
  const { db } = await import('../../db');
  const s = await import('../../db/schema');
  const { hashPassword } = await import('../auth');
  const { DEFAULT_VISIBILITY } = await import('../../db/types');
  const [sa] = await db.select().from(s.accounts);
  for (const id of ['TA', 'TB']) await db.insert(s.tournaments).values({ id, name: `Camp ${id}`, slug: id, ownerId: sa.id, visibility: DEFAULT_VISIBILITY });
  await db.insert(s.phases).values({ id: 'ph', tournamentId: 'TA', order: 1, name: 'F', method: 'swiss', config: {}, scoring: {}, startRound: 1, endRound: 1 } as never);
  await db.insert(s.rounds).values({ id: 'r1', tournamentId: 'TA', phaseId: 'ph', number: 1 });
  await db.insert(s.people).values([
    { id: 'p1', displayName: 'Joan Martorell', barrufNumero: 55 },                                   // destí principal
    { id: 'p2', displayName: 'JOAN  Martorell', club: 'Club X', phone: '+34600000000' },             // duplicat (sense BARRUF)
    { id: 'p3', displayName: 'Maria Compte', barrufNumero: 77, shareContact: true, phone: '+34611111111' }, // amb compte
    { id: 'p4', displayName: 'Maria C.' },                                                            // destí sense compte
    { id: 'p5', displayName: 'Pere Sol', barrufNumero: 99 },
    { id: 'p6', displayName: 'Pere Lluna', barrufNumero: 99 },                                         // mateix BARRUF (duplicat)
    { id: 'p7', displayName: 'Altre 1', barrufNumero: 1 },
    { id: 'p8', displayName: 'Altre 2', barrufNumero: 2 },                                            // BARRUF diferent
    { id: 'p9', displayName: 'Compte B' },
  ]);
  await db.insert(s.accounts).values([
    { id: 'a3', personId: 'p3', username: 'maria', passwordHash: hashPassword('pw'), role: 'user' },
    { id: 'a9', personId: 'p9', username: 'compteb', passwordHash: hashPassword('pw'), role: 'user' },
    { id: 'a1', personId: 'p1', username: 'joan', passwordHash: hashPassword('pw'), role: 'user' },
  ]);
  await db.insert(s.entries).values([
    { id: 'e1', tournamentId: 'TA', personId: 'p1' },
    { id: 'e2', tournamentId: 'TB', personId: 'p2' },
    { id: 'e2b', tournamentId: 'TA', personId: 'p2' }, // p2 també a TA -> conflicte amb p1
    { id: 'e3', tournamentId: 'TB', personId: 'p3' },
    { id: 'e4', tournamentId: 'TA', personId: 'p4' },
  ]);
  await db.insert(s.matches).values({ id: 'm1', roundId: 'r1', tableNumber: 1 });
  await db.insert(s.matchParticipants).values([
    { id: 'x1', matchId: 'm1', entryId: 'e1', seat: 1, rank: 1, score: 400 },
    { id: 'x2', matchId: 'm1', entryId: 'e4', seat: 2, rank: 2, score: 300 },
  ]);
  console.log('seed ok');
}

class Client {
  cookies = new Map<string, string>();
  constructor(private base: string) {}
  async req(method: string, path: string, body?: unknown) {
    const res = await fetch(this.base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.cookies.set(kv.slice(0, i), kv.slice(i + 1)); }
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  }
  login(u: string, p: string) { return this.req('POST', '/api/auth/login', { username: u, password: p }); }
}

async function run(base: string) {
  const admin = new Client(base); await admin.login('admin', process.env.SUPERADMIN_PASSWORD ?? 'x');
  const user = new Client(base); await user.login('compteb', 'pw');
  const guest = new Client(base);
  const M = '/api/people/merge';

  // Permisos
  for (const [nom, c, st] of [['guest', guest, 401], ['user', user, 403]] as const) {
    check(`${nom} preview`, (await c.req('GET', `${M}?source=p2&target=p1`)).status, st);
    check(`${nom} merge`, (await c.req('POST', M, { sourceId: 'p2', targetId: 'p1' })).status, st);
    check(`${nom} undo`, (await c.req('POST', `${M}/xx/undo`)).status, st);
    check(`${nom} history`, (await c.req('GET', `${M}/history`)).status, st);
    check(`${nom} duplicates`, (await c.req('GET', '/api/people/duplicates')).status, st);
  }

  // Duplicats suggerits
  const dup = (await admin.req('GET', '/api/people/duplicates')).json;
  check('duplicat per BARRUF', dup.filter((g: any) => g.motiu === 'barruf').map((g: any) => [g.clau, g.persones.map((p: any) => p.id).sort()]), [['BARRUF #99', ['p5', 'p6']]]);
  check('duplicat per nom', dup.filter((g: any) => g.motiu === 'nom').map((g: any) => g.persones.map((p: any) => p.id).sort()), [['p1', 'p2']]);

  // Validació
  check('preview sense paràmetres', (await admin.req('GET', M)).status, 400);
  check('preview mateixa persona', (await admin.req('GET', `${M}?source=p1&target=p1`)).status, 400);
  check('preview persona inexistent', (await admin.req('GET', `${M}?source=zz&target=p1`)).status, 404);
  check('merge cos no vàlid', (await admin.req('POST', M, { sourceId: 1, targetId: 'p1' })).status, 400);

  // Conflicts
  const c1 = (await admin.req('GET', `${M}?source=p2&target=p1`)).json;
  check('conflicte: mateixa competició', c1.conflicts, ['Les dues són a la competició «Camp TA»: cal treure\'n una abans.']);
  check('merge bloquejat per conflicte', (await admin.req('POST', M, { sourceId: 'p2', targetId: 'p1' })).status, 409);
  check('conflicte: dos comptes', (await admin.req('GET', `${M}?source=p9&target=p1`)).json.conflicts.length, 1);
  check('conflicte: BARRUF diferent', (await admin.req('GET', `${M}?source=p7&target=p8`)).json.conflicts[0].includes('BARRUF diferents'), true);
  check('merge BARRUF diferent bloquejat', (await admin.req('POST', M, { sourceId: 'p7', targetId: 'p8' })).status, 409);

  // Fusió amb compte: p3 (compte, BARRUF 77, consent) -> p4 (sense compte, entry a TA amb partida)
  const pv = (await admin.req('GET', `${M}?source=p3&target=p4`)).json;
  check('previsualització', [pv.conflicts, pv.inherits.sort(), pv.source.hasAccount, pv.source.entries.length, pv.target.entries[0].matches], [[], ['barrufNumero', 'phone'], true, 1, 1]);
  const f = await admin.req('POST', M, { sourceId: 'p3', targetId: 'p4' });
  check('fusiona', f.status, 201);
  check('origen desaparegut', (await admin.req('GET', '/api/people?q=Compte')).json.map((p: any) => p.id).sort(), ['p9']);
  const dest = (await admin.req('GET', '/api/people?q=Maria&tournamentId=TB')).json;
  check('destí hereta BARRUF, compte i inscripcions', [dest.length, dest[0].id, dest[0].barrufNumero, dest[0].hasAccount, dest[0].enrolled], [1, 'p4', 77, true, true]);
  check('el compte segueix funcionant', (await new Client(base).login('maria', 'pw')).status, 200);
  const mc = new Client(base); await mc.login('maria', 'pw');
  check('consentiment segueix el compte', (await mc.req('GET', '/api/account/contact')).json, { phone: '+34611111111', shareContact: true });
  const hist = (await admin.req('GET', `${M}/history`)).json;
  check('historial', [hist.length, hist[0].source, hist[0].target, hist[0].entries, hist[0].undone], [1, 'Maria Compte', 'Maria C.', 1, false]);

  // Desfer
  check('desfer', (await admin.req('POST', `${M}/${hist[0].id}/undo`)).status, 200);
  const rec = (await admin.req('GET', '/api/people?q=Maria&tournamentId=TB')).json;
  check('origen recuperat amb BARRUF i compte', rec.map((p: any) => [p.id, p.barrufNumero, p.hasAccount, p.enrolled]).sort(), [['p3', 77, true, true], ['p4', null, false, false]]);
  check('consentiment restaurat al destí', (await mc.req('GET', '/api/account/contact')).json.shareContact, true);
  check('desfer dues vegades', (await admin.req('POST', `${M}/${hist[0].id}/undo`)).status, 409);
  check('historial marca desfet', (await admin.req('GET', `${M}/history`)).json[0].undone, true);
  check('desfer inexistent', (await admin.req('POST', `${M}/zz/undo`)).status, 404);

  // Fusió normal sense conflicte: p6 -> p5 (mateix BARRUF; el destí ja el té)
  check('merge mateix BARRUF', (await admin.req('POST', M, { sourceId: 'p6', targetId: 'p5' })).status, 201);
  check('duplicat resolt', (await admin.req('GET', '/api/people/duplicates')).json.filter((g: any) => g.motiu === 'barruf').length, 0);
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('people-merge-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
