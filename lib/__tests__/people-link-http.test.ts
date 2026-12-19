/**
 * Proves HTTP: afegir usuaris (amb compte) a un campionat i vincular-los al BARRUF.
 *   DATA_DIR=/tmp/y SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/people-link-http.test.ts seed
 *   DATA_DIR=/tmp/y SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/people-link-http.test.ts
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
  await db.insert(s.tournaments).values({ id: 'T', name: 'T', slug: 'T', ownerId: sa.id, visibility: DEFAULT_VISIBILITY });
  await db.insert(s.tournaments).values({ id: 'T3', name: 'T3', slug: 'T3', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, status: 'registration' });
  await db.insert(s.tournaments).values({ id: 'T2', name: 'T2', slug: 'T2', ownerId: sa.id, visibility: DEFAULT_VISIBILITY });
  await db.insert(s.people).values([
    { id: 'pa', displayName: 'Anna Usuària' },
    { id: 'pb', displayName: 'Berta Registre', barrufNumero: 777 },
    { id: 'pc', displayName: 'Carla Usuària' },
  ]);
  await db.insert(s.accounts).values([
    { id: 'aa', personId: 'pa', username: 'anna', passwordHash: hashPassword('pw'), role: 'user' },
    { id: 'ac', personId: 'pc', username: 'carla', passwordHash: hashPassword('pw'), role: 'user' },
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
  const anna = new Client(base); await anna.login('anna', 'pw');
  const guest = new Client(base);

  // Cerca al registre: amb compte i inscrit
  check('cerca guest', (await guest.req('GET', '/api/people?q=Usu')).status, 401);
  check('cerca user', (await anna.req('GET', '/api/people?q=Usu')).status, 403);
  const r = await admin.req('GET', '/api/people?q=Usu&tournamentId=T');
  check('cerca admin', r.json.map((p: any) => [p.displayName, p.hasAccount, p.enrolled]), [['Anna Usuària', true, false], ['Carla Usuària', true, false]]);
  check('cap dada de contacte ni usuari', JSON.stringify(r.json).match(/username|phone|email|passw/), null);

  // Afegir l'usuari al campionat
  const E = '/api/tournaments/T/entries';
  check('afegir user (403)', (await anna.req('POST', E, { personId: 'pa' })).status, 403);
  const add = await admin.req('POST', E, { personId: 'pa', rating: 1200 });
  check('afegir usuari', [add.status, add.json.displayName, add.json.rating], [201, 'Anna Usuària', 1200]);
  check('duplicat', (await admin.req('POST', E, { personId: 'pa' })).status, 409);
  check('persona inexistent', (await admin.req('POST', E, { personId: 'zzz' })).status, 404);
  check('ara figura com a inscrit', (await admin.req('GET', '/api/people?q=Anna&tournamentId=T')).json[0].enrolled, true);
  check('en un altre campionat no', (await admin.req('GET', '/api/people?q=Anna&tournamentId=T2')).json[0].enrolled, false);
  // L'usuari, un cop inscrit, es reconeix a la trobada (getViewer per compte)
  check('GET meetup com a user inscrit', (await anna.req('GET', '/api/tournaments/T/meetup')).status, 404); // mòdul apagat

  // Alta amb número BARRUF vinculat: reutilitza la persona, no en crea una de nova
  const viaBarruf = await admin.req('POST', E, { displayName: 'Bertha (nom del BARRUF)', barrufNumero: 777 });
  check('reutilitza la persona vinculada', [viaBarruf.status, viaBarruf.json.displayName, viaBarruf.json.personId], [201, 'Berta Registre', 'pb']);
  check('segon alta amb el mateix BARRUF', (await admin.req('POST', E, { displayName: 'Bertha', barrufNumero: 777 })).status, 409);
  check('nom nou amb BARRUF lliure crea persona', (await admin.req('POST', E, { displayName: 'Nou Jugador', barrufNumero: 999 })).status, 201);
  check('sense BARRUF crea persona', (await admin.req('POST', E, { displayName: 'Altre Nou' })).status, 201);

  // Coincidències exactes per a la importació (suggeriment, mai fusió)
  const MT = '/api/people/match';
  check('match guest', (await guest.req('POST', MT, { names: ['x'] })).status, 401);
  check('match user', (await anna.req('POST', MT, { names: ['x'] })).status, 403);
  check('match cos no vàlid', (await admin.req('POST', MT, { names: 'x' })).status, 400);
  check('match noms no text', (await admin.req('POST', MT, { names: [1] })).status, 400);
  check('match massa noms', (await admin.req('POST', MT, { names: Array(1001).fill('a') })).status, 400);
  const mm = await admin.req('POST', MT, { names: ['anna usuaria', 'ANNA  USUÀRIA', 'Ningú Desconegut', ''], tournamentId: 'T' });
  check('match sense accents ni majúscules', Object.keys(mm.json.matches).sort(), ['ANNA  USUÀRIA', 'anna usuaria']);
  check('match dades', [mm.json.matches['anna usuaria'][0].id, mm.json.matches['anna usuaria'][0].hasAccount, mm.json.matches['anna usuaria'][0].enrolled], ['pa', true, true]);
  check('match sense dades de contacte', JSON.stringify(mm.json).match(/phone|email|username/), null);
  check('match buit', (await admin.req('POST', MT, { names: [] })).json, { matches: {} });

  // Sol·licitud anònima escrita a mà: l'admin pot dir que és una persona del registre (cap duplicat)
  const sol = await guest.req('POST', '/api/tournaments/T3/registrations', { displayName: 'Berta R.' });
  check('sol·licitud anònima', sol.status, 201);
  const reqs = await admin.req('GET', '/api/tournaments/T3/registrations');
  const rid = (reqs.json.requests ?? reqs.json)[0]?.id;
  check('sol·licitud pendent visible', typeof rid, 'string');
  check('accepta amb persona inexistent', (await admin.req('PATCH', `/api/tournaments/T3/registrations/${rid}`, { action: 'accept', personId: 'zzz' })).status, 404);
  check('accepta amb persona no vàlida', (await admin.req('PATCH', `/api/tournaments/T3/registrations/${rid}`, { action: 'accept', personId: 5 })).status, 400);
  check('user no pot acceptar', (await anna.req('PATCH', `/api/tournaments/T3/registrations/${rid}`, { action: 'accept', personId: 'pb' })).status, 403);
  check('accepta com a persona existent', (await admin.req('PATCH', `/api/tournaments/T3/registrations/${rid}`, { action: 'accept', personId: 'pb' })).status, 200);
  check('Berta inscrita a T3 i sense duplicat', (await admin.req('GET', '/api/people?q=Bert&tournamentId=T3')).json.map((p: any) => [p.displayName, p.enrolled]), [['Berta Registre', true]]);

  // Comptes: es reutilitza la persona (BARRUF o personId), mai se'n crea un duplicat
  const A = '/api/accounts';
  check('compte: user no pot', (await anna.req('POST', A, { username: 'x', password: 'secret1' })).status, 403);
  const viaB = await admin.req('POST', A, { username: 'berta', password: 'secret1', role: 'user', barrufNumero: 777, displayName: 'Bertha del BARRUF' });
  check('compte via BARRUF reutilitza la persona', [viaB.status, viaB.json.displayName], [201, 'Berta Registre']);
  check('no hi ha duplicat de Berta', (await admin.req('GET', '/api/people?q=Bert')).json.map((p: any) => p.displayName), ['Berta Registre']);
  check('segon compte pel mateix BARRUF', (await admin.req('POST', A, { username: 'berta2', password: 'secret1', barrufNumero: 777, displayName: 'Z' })).status, 409);
  check('compte per persona que ja en té', (await admin.req('POST', A, { username: 'c2', password: 'secret1', personId: 'pc' })).status, 409);
  check('compte per persona inexistent', (await admin.req('POST', A, { username: 'c3', password: 'secret1', personId: 'zzz' })).status, 404);
  const nova = await admin.req('POST', A, { username: 'dora', password: 'secret1', role: 'user', displayName: 'Dora Nova', barrufNumero: 4242 });
  check('persona nova amb BARRUF lliure', [nova.status, nova.json.displayName], [201, 'Dora Nova']);
  check('la nova té el número', (await admin.req('GET', '/api/people?q=Dora')).json[0].barrufNumero, 4242);
  check('compte sense nom ni persona', (await admin.req('POST', A, { username: 'e', password: 'secret1' })).status, 400);

  // Editar un jugador: el número BARRUF no es pot repetir
  const entA = add.json.id;
  check('editar: BARRUF d\'una altra persona', (await admin.req('PATCH', `/api/tournaments/T/entries/${entA}`, { barrufNumero: 777 })).status, 409);
  check('editar: BARRUF no vàlid', (await admin.req('PATCH', `/api/tournaments/T/entries/${entA}`, { barrufNumero: 'x' })).status, 400);
  check('editar: BARRUF lliure', (await admin.req('PATCH', `/api/tournaments/T/entries/${entA}`, { barrufNumero: 31337 })).status, 200);
  check('editar: el mateix número de la mateixa persona', (await admin.req('PATCH', `/api/tournaments/T/entries/${entA}`, { barrufNumero: 31337 })).status, 200);
  check('editar: desvincular', (await admin.req('PATCH', `/api/tournaments/T/entries/${entA}`, { barrufNumero: null })).status, 200);

  // Vincle BARRUF
  const P = '/api/people/pa';
  check('vincle guest', (await guest.req('PATCH', P, { barrufNumero: 123 })).status, 401);
  check('vincle user', (await anna.req('PATCH', P, { barrufNumero: 123 })).status, 403);
  check('vincle no enter', (await admin.req('PATCH', P, { barrufNumero: 'x' })).status, 400);
  check('vincle negatiu', (await admin.req('PATCH', P, { barrufNumero: -1 })).status, 400);
  check('vincle sense camp', (await admin.req('PATCH', P, {})).status, 400);
  check('persona inexistent', (await admin.req('PATCH', '/api/people/zzz', { barrufNumero: 5 })).status, 404);
  check('número ja vinculat', (await admin.req('PATCH', P, { barrufNumero: 777 })).status, 409);
  check('vincula', (await admin.req('PATCH', P, { barrufNumero: 123 })).json, { ok: true, barrufNumero: 123 });
  check('revincula el mateix', (await admin.req('PATCH', P, { barrufNumero: 123 })).status, 200);
  check('cerca mostra el vincle', (await admin.req('GET', '/api/people?q=Anna')).json[0].barrufNumero, 123);
  check('desvincula', (await admin.req('PATCH', P, { barrufNumero: null })).json.barrufNumero, null);
  check('número alliberat', (await admin.req('PATCH', '/api/people/pc', { barrufNumero: 123 })).status, 200);
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('people-link-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
