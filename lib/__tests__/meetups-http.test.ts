/**
 * Proves HTTP de l'API de trobades (autorització i casos límit).
 * Cal el servidor en marxa sobre la mateixa BD (DATA_DIR):
 *   DATA_DIR=/tmp/x SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/meetups-http.test.ts seed
 *   DATA_DIR=/tmp/x SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/meetups-http.test.ts
 */
export {};
let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.error(`✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
  }
}

async function seed() {
  const { db } = await import('../../db');
  const s = await import('../../db/schema');
  const { hashPassword } = await import('../auth');
  const { DEFAULT_VISIBILITY } = await import('../../db/types');
  const { eq } = await import('drizzle-orm');
  const [sa] = await db.select().from(s.accounts);
  await db.insert(s.tournaments).values({ id: 'T', name: 'T', slug: 'T', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, meetupsEnabled: true });
  await db.insert(s.tournaments).values({ id: 'OFF', name: 'Off', slug: 'OFF', ownerId: sa.id, visibility: DEFAULT_VISIBILITY });
  await db.insert(s.phases).values({ id: 'ph', tournamentId: 'T', order: 1, name: 'F', method: 'swiss', config: {}, scoring: {}, startRound: 1, endRound: 2 } as never);
  await db.insert(s.rounds).values({ id: 'r1', tournamentId: 'T', phaseId: 'ph', number: 1 });
  for (const [i, n] of ['Anna', 'Bernat', 'Clara'].entries()) {
    await db.insert(s.people).values({ id: `p${i}`, displayName: n, phone: i === 1 ? '+34 612 345 678' : null });
    await db.insert(s.entries).values({ id: `e${i}`, tournamentId: 'T', personId: `p${i}` });
  }
  await db.insert(s.matches).values({ id: 'm1', roundId: 'r1', tableNumber: 1 });
  await db.insert(s.matchParticipants).values([
    { id: 'a', matchId: 'm1', entryId: 'e0', seat: 1 },
    { id: 'b', matchId: 'm1', entryId: 'e1', seat: 2 },
  ]);
  // Compte «user» d'Anna (inscrita) i d'un tercer sense inscripció.
  await db.insert(s.accounts).values({ id: 'acc0', personId: 'p0', username: 'anna', passwordHash: hashPassword('pw'), role: 'user' });
  // Bernat (e1) també té compte: pot donar consentiment per al seu contacte.
  await db.insert(s.accounts).values({ id: 'acc1', personId: 'p1', username: 'bernat', passwordHash: hashPassword('pw'), role: 'user' });
  await db.insert(s.people).values({ id: 'pz', displayName: 'Foraster' });
  await db.insert(s.accounts).values({ id: 'accz', personId: 'pz', username: 'foraster', passwordHash: hashPassword('pw'), role: 'user' });
  void eq;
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
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      this.cookies.set(kv.slice(0, i), kv.slice(i + 1));
    }
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  }
  async html(path: string) {
    const res = await fetch(this.base + path, { headers: { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } });
    return { status: res.status, text: await res.text() };
  }
  login(username: string, password: string) { return this.req('POST', '/api/auth/login', { username, password }); }
}

async function run(base: string) {
  const admin = new Client(base); await admin.login('admin', process.env.SUPERADMIN_PASSWORD ?? 'x');
  const anna = new Client(base); await anna.login('anna', 'pw');
  const foraster = new Client(base); await foraster.login('foraster', 'pw');
  const guest = new Client(base);
  const bernat = new Client(base); await bernat.login('bernat', 'pw');
  const device = new Client(base); // «Sóc jo» sense compte (Clara)
  check('identify', (await device.req('POST', '/api/tournaments/T/identify', { entryId: 'e2' })).status, 200);

  const M = '/api/tournaments/T/meetup';
  const body = { title: 'Dimecres', startsAt: '2026-12-23T19:00:00Z', location: 'Casal' };

  // Flag apagat: tot 404 (admin inclòs)
  check('flag off GET', (await admin.req('GET', '/api/tournaments/OFF/meetup')).status, 404);
  check('flag off PUT', (await admin.req('PUT', '/api/tournaments/OFF/meetup', body)).status, 404);
  check('flag off att', (await anna.req('POST', '/api/tournaments/OFF/meetup/attendance', { status: 'confirmed' })).status, 404);

  // Escriptura d'admin: 401/403
  check('PUT convidat', (await guest.req('PUT', M, body)).status, 401);
  check('PUT user', (await anna.req('PUT', M, body)).status, 403);
  check('PUT dispositiu', (await device.req('PUT', M, body)).status, 401);
  check('matches user', (await anna.req('PUT', M + '/matches', { matchIds: ['m1'] })).status, 403);
  check('DELETE user', (await anna.req('DELETE', M)).status, 403);

  // Sense trobada
  check('GET buit', (await anna.req('GET', M)).json.meetup, null);
  check('PUT dades dolentes', (await admin.req('PUT', M, { title: 'x' })).status, 400);
  check('PUT ok', (await admin.req('PUT', M, body)).status, 200);
  check('matches sense llista', (await admin.req('PUT', M + '/matches', {})).status, 400);
  check('matches inexistent', (await admin.req('PUT', M + '/matches', { matchIds: ['nope'] })).status, 400);
  check('matches ok', (await admin.req('PUT', M + '/matches', { matchIds: ['m1'] })).status, 200);

  // Esborrany: els jugadors no el veuen ni hi poden respondre
  check('esborrany ocult', (await anna.req('GET', M)).json.meetup, null);
  check('esborrany guest', (await guest.req('GET', M)).json.meetup, null);
  check('esborrany att', (await anna.req('POST', M + '/attendance', { status: 'confirmed' })).status, 404);
  check('admin veu esborrany', (await admin.req('GET', M)).json.meetup.status, 'draft');
  check('admin veu candidates', (await admin.req('GET', M)).json.candidates.length, 1);

  // Confirmada
  check('confirma', (await admin.req('PUT', M, { ...body, status: 'confirmed' })).status, 200);
  const g = await anna.req('GET', M);
  check('user veu', g.json.meetup.title, 'Dimecres');
  check('user sense candidates', g.json.candidates, undefined);
  check('guest veu', (await guest.req('GET', M)).status, 200);
  check('cap telèfon a la vista', JSON.stringify(g.json).includes('612'), false);

  // Assistència
  check('guest no pot', (await guest.req('POST', M + '/attendance', { status: 'confirmed' })).status, 403);
  check('estat dolent', (await anna.req('POST', M + '/attendance', { status: 'x' })).status, 400);
  check('foraster no inscrit', (await foraster.req('POST', M + '/attendance', { status: 'confirmed' })).status, 403);
  check('pending prohibit', (await anna.req('POST', M + '/attendance', { status: 'pending' })).status, 403);
  check('no pot marcar un altre', (await anna.req('POST', M + '/attendance', { status: 'declined', entryId: 'e1' })).json, { ok: true });
  const v1 = (await anna.req('GET', M)).json;
  check('entryId ignorat per user (marca el seu)', v1.attendees.find((a: any) => a.name === 'Anna').status, 'declined');
  check('l\'altre no s\'ha tocat', v1.attendees.find((a: any) => a.name === 'Bernat').status, 'pending');
  check('Anna confirma amb partida', (await anna.req('POST', M + '/attendance', { status: 'confirmed', matchId: 'm1', rivalContacted: true })).status, 200);
  check('dispositiu Clara: partida aliena', (await device.req('POST', M + '/attendance', { status: 'confirmed', matchId: 'm1' })).status, 400);
  check('dispositiu Clara ok', (await device.req('POST', M + '/attendance', { status: 'confirmed' })).status, 200);

  // Admin preval
  check('admin marca Anna', (await admin.req('POST', M + '/attendance', { status: 'declined', entryId: 'e0' })).status, 200);
  check('Anna no el desfà', (await anna.req('POST', M + '/attendance', { status: 'confirmed', matchId: 'm1' })).status, 409);
  check('admin entry d\'un altre campionat', (await admin.req('POST', M + '/attendance', { status: 'declined', entryId: 'zzz' })).status, 404);
  check('admin neteja', (await admin.req('POST', M + '/attendance', { status: 'pending', entryId: 'e0' })).status, 200);

  // Telèfon (e1 = Bernat té telèfon)
  const C = '/api/tournaments/T/entries/e1/contact';
  check('contacte convidat', (await guest.req('GET', C)).status, 401);
  check('contacte dispositiu', (await device.req('GET', C)).status, 401);
  check('contacte foraster', (await foraster.req('GET', C)).status, 403);
  // Sense consentiment (per defecte) un altre jugador amb compte NO pot contactar-lo
  const sense = await anna.req('GET', C);
  check('contacte user sense consentiment', [sense.status, sense.json.error], [403, 'Aquest jugador no ha autoritzat que el contactin']);
  check('contacte: el propi sí', (await bernat.req('GET', C)).json.phone, '+34612345678');
  // Consentiment: només el titular del compte
  check('consentiment guest', (await guest.req('PUT', '/api/account/contact', { shareContact: true })).status, 401);
  check('consentiment dispositiu', (await device.req('PUT', '/api/account/contact', { shareContact: true })).status, 401);
  check('GET propi guest', (await guest.req('GET', '/api/account/contact')).status, 401);
  check('consentiment valor no vàlid', (await bernat.req('PUT', '/api/account/contact', { shareContact: 'si' })).status, 400);
  check('consentiment buit', (await bernat.req('PUT', '/api/account/contact', {})).status, 400);
  check('sense telèfon no es pot compartir', (await foraster.req('PUT', '/api/account/contact', { shareContact: true })).status, 400);
  check('telèfon propi sense prefix', (await foraster.req('PUT', '/api/account/contact', { phone: '612345678' })).status, 400);
  check('telèfon propi ok', (await foraster.req('PUT', '/api/account/contact', { phone: '+44 20 7946 0958' })).status, 200);
  check('per defecte no comparteix', (await foraster.req('GET', '/api/account/contact')).json, { phone: '+442079460958', shareContact: false });
  await foraster.req('PUT', '/api/account/contact', { shareContact: true });
  await foraster.req('PUT', '/api/account/contact', { phone: null });
  check('esborrar el telèfon desfà el consentiment', (await foraster.req('GET', '/api/account/contact')).json, { phone: null, shareContact: false });
  check('Bernat autoritza', (await bernat.req('PUT', '/api/account/contact', { shareContact: true })).json, { ok: true, shareContact: true });
  const ok = await anna.req('GET', C);
  check('contacte user amb consentiment', [ok.status, ok.json.whatsapp], [200, 'https://wa.me/34612345678']);
  check('contacte foraster (no inscrit) encara no', (await foraster.req('GET', C)).status, 403);
  check('Bernat revoca', (await bernat.req('PUT', '/api/account/contact', { shareContact: false })).status, 200);
  check('revocat: Anna ja no', (await anna.req('GET', C)).status, 403);
  check('admin no depèn del consentiment', (await admin.req('GET', C)).status, 200);
  await bernat.req('PUT', '/api/account/contact', { shareContact: true });
  check('contacte admin', (await admin.req('GET', C)).json.phone, '+34612345678');
  check('contacte entry inexistent', (await admin.req('GET', '/api/tournaments/T/entries/zzz/contact')).status, 404);
  check('contacte sense telèfon', (await admin.req('GET', '/api/tournaments/T/entries/e2/contact')).json, { phone: null, whatsapp: null });

  // Dades personals amagades per defecte: el número no és mai a l'HTML de les pàgines
  const filtra = (t: string) => /612\s?345\s?678|612345678|34612345678/.test(t);
  for (const [qui, c] of [['admin', admin], ['user', anna], ['convidat', guest], ['dispositiu', device]] as const) {
    for (const pag of ['/campionat/T/jugadors', '/campionat/T/jugadors/e1', '/campionat/T/trobades']) {
      const r = await c.html(pag);
      check(`HTML sense telèfon (${qui} ${pag})`, [r.status < 500, filtra(r.text)], [true, false]);
    }
  }
  const ed = await admin.req('PATCH', '/api/tournaments/T/entries/e1', { email: 'x@y.cat' });
  check('PATCH no retorna telèfon ni correu', [ed.json.phone, ed.json.email], [undefined, undefined]);
  check('contacte sense memòria cau', (await fetch(base + '/api/tournaments/T/entries/e1/contact', { headers: { Cookie: [...admin.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } })).headers.get('cache-control'), 'no-store');

  // Telèfon invàlid a la gestió de jugadors
  check('telèfon sense prefix', (await admin.req('PATCH', '/api/tournaments/T/entries/e1', { phone: '612345678' })).status, 400);
  check('telèfon amb prefix', (await admin.req('PATCH', '/api/tournaments/T/entries/e1', { phone: '+34 611 000 000' })).status, 200);
  check('telèfon desat normalitzat', (await admin.req('GET', '/api/tournaments/T/entries/e1/contact')).json.phone, '+34611000000');

  // Esborrar
  check('DELETE admin', (await admin.req('DELETE', M)).status, 200);
  check('DELETE de nou', (await admin.req('DELETE', M)).status, 404);
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('meetups-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
