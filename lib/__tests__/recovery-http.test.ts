/**
 * Proves HTTP: límit d'intents al login, recuperació amb enllaç de l'organització
 * i amb codis de recuperació.
 *   DATA_DIR=/tmp/v SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/recovery-http.test.ts seed
 *   DATA_DIR=/tmp/v SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/recovery-http.test.ts
 */
export {};
let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); }
}

async function seed() {
  const { createHash } = await import('crypto');
  const { db } = await import('../../db');
  const s = await import('../../db/schema');
  const { hashPassword } = await import('../auth');
  const { DEFAULT_VISIBILITY } = await import('../../db/types');
  const [sa] = await db.select().from(s.accounts);
  await db.insert(s.people).values([
    { id: 'pana', displayName: 'Ana' }, { id: 'pbea', displayName: 'Bea' }, { id: 'pcoc', displayName: 'Cocó Sense Compte' },
    { id: 'padm', displayName: 'Admin Dos' }, { id: 'pdes', displayName: 'Desactivada' }, { id: 'plock', displayName: 'Lock' },
    { id: 'pcod', displayName: 'Cod' }, { id: 'pbis', displayName: 'Bis' },
  ]);
  await db.insert(s.accounts).values([
    { id: 'a-ana', personId: 'pana', username: 'ana', passwordHash: hashPassword('secret-ana'), role: 'user' },
    { id: 'a-bea', personId: 'pbea', username: 'bea', passwordHash: hashPassword('secret-bea'), role: 'user' },
    { id: 'a-adm', personId: 'padm', username: 'adm2', passwordHash: hashPassword('secret-adm'), role: 'admin' },
    { id: 'a-des', personId: 'pdes', username: 'desactivada', passwordHash: hashPassword('secret-des'), role: 'user', isActive: false },
    { id: 'a-lock', personId: 'plock', username: 'lock', passwordHash: hashPassword('secret-lock'), role: 'user' },
    { id: 'a-cod', personId: 'pcod', username: 'cod', passwordHash: hashPassword('secret-cod'), role: 'user' },
    { id: 'a-bis', personId: 'pbis', username: 'bis', passwordHash: hashPassword('secret-bis'), role: 'user' },
  ]);
  await db.insert(s.tournaments).values([
    { id: 'TA', name: 'Camp A', slug: 'TA', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, status: 'active' },
    { id: 'TB', name: 'Camp B', slug: 'TB', ownerId: 'a-adm', visibility: DEFAULT_VISIBILITY, status: 'active' },
  ]);
  await db.insert(s.entries).values([
    { id: 'eA', tournamentId: 'TA', personId: 'pana' }, { id: 'eB', tournamentId: 'TB', personId: 'pbea' },
    { id: 'eC', tournamentId: 'TA', personId: 'pcoc' }, { id: 'eD', tournamentId: 'TA', personId: 'pdes' },
  ]);
  const h = (t: string) => createHash('sha256').update(t).digest('hex');
  await db.insert(s.passwordResets).values([
    { id: 'r-exp', accountId: 'a-bis', tokenHash: h('EXPTOKEN'), expiresAt: new Date(Date.now() - 3600000) },
    { id: 'r-used', accountId: 'a-bis', tokenHash: h('USEDTOKEN'), expiresAt: new Date(Date.now() + 3600000), usedAt: new Date() },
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
    return { status: res.status, json: (await res.json().catch(() => null)) as any, retry: res.headers.get('retry-after') };
  }
  login(u: string, p: string) { return this.req('POST', '/api/auth/login', { username: u, password: p }); }
}

async function run(base: string) {
  const admin = new Client(base); await admin.login('admin', process.env.SUPERADMIN_PASSWORD ?? 'x');
  const adm2 = new Client(base); await adm2.login('adm2', 'secret-adm');
  const ana = new Client(base); await ana.login('ana', 'secret-ana');
  const guest = new Client(base);
  const nou = () => new Client(base);
  const W = '/api/password-reset';

  // ── Login: missatge uniforme i validació
  const mal = await nou().login('ana', 'no');
  const ine = await nou().login('no-existeix', 'no');
  check('login: mateix error per a usuari inexistent i contrasenya errònia', [mal.status, ine.status, mal.json.error === ine.json.error], [401, 401, true]);
  check('login: desactivat no entra', (await nou().login('desactivada', 'secret-des')).status, 401);
  check('login: cos incomplet', (await nou().req('POST', '/api/auth/login', { username: 'ana' })).status, 400);
  check('login: no text', (await nou().req('POST', '/api/auth/login', { username: { $ne: 1 }, password: 'x' })).status, 400);

  // ── Login: límit d'errors (5 per IP+usuari) i que un èxit reinicia el comptador
  for (let i = 0; i < 4; i++) await nou().login('cod', 'malament');
  check('login: 4 errors + èxit', (await nou().login('cod', 'secret-cod')).status, 200);
  for (let i = 0; i < 4; i++) await nou().login('cod', 'malament');
  check('login: l\'èxit ha reiniciat el comptador', (await nou().login('cod', 'secret-cod')).status, 200);

  // ── Canvi de contrasenya: límit d'errors per compte
  const bisC = nou(); await bisC.login('bis', 'secret-bis');
  for (let i = 0; i < 5; i++) await bisC.req('PUT', '/api/account/password', { current: 'no', next: 'nova-clau-1' });
  check('canvi de contrasenya bloquejat tras 5 errors', (await bisC.req('PUT', '/api/account/password', { current: 'secret-bis', next: 'nova-clau-1' })).status, 429);

  // ── Enllaç de recuperació generat per l'organització
  check('enllaç: guest', (await guest.req('POST', '/api/people/pana/recovery')).status, 401);
  check('enllaç: user', (await ana.req('POST', '/api/people/pbea/recovery')).status, 403);
  check('enllaç: admin d\'una altra competició', (await adm2.req('POST', '/api/people/pana/recovery')).status, 403);
  check('enllaç: persona sense compte', (await admin.req('POST', '/api/people/pcoc/recovery')).status, 404);
  check('enllaç: persona inexistent', (await admin.req('POST', '/api/people/zzz/recovery')).status, 404);
  check('enllaç: compte desactivat', (await admin.req('POST', '/api/people/pdes/recovery')).status, 409);
  check('enllaç: l\'admin no recupera un admin', (await adm2.req('POST', '/api/people/padm/recovery')).status, 403);
  const rb = await adm2.req('POST', '/api/people/pbea/recovery');
  check('enllaç: admin de la seva competició', [rb.status, rb.json.url.startsWith('/recuperacio/')], [201, true]);
  const rAdmin = await admin.req('POST', '/api/people/padm/recovery');
  check('enllaç: el superadmin recupera un admin', rAdmin.status, 201);

  const tokB = rb.json.url.split('/').pop();
  check('info: vàlid', (await guest.req('GET', `${W}?token=${tokB}`)).json, { valid: true, displayName: 'Bea' });
  check('info: inventat', (await guest.req('GET', `${W}?token=nope`)).status, 404);
  check('info: sense token', (await guest.req('GET', W)).status, 404);
  check('info: caducat', (await guest.req('GET', `${W}?token=EXPTOKEN`)).json, { valid: false, reason: 'expired' });
  check('info: usat', (await guest.req('GET', `${W}?token=USEDTOKEN`)).json, { valid: false, reason: 'used' });

  check('restableix: contrasenya curta', (await guest.req('PUT', W, { token: tokB, password: '123' })).status, 400);
  check('restableix: massa llarga', (await guest.req('PUT', W, { token: tokB, password: 'x'.repeat(201) })).status, 400);
  check('restableix: sense dades', (await guest.req('PUT', W, { password: 'nova-clau-1' })).status, 400);
  check('restableix: token inventat', (await guest.req('PUT', W, { token: 'nope', password: 'nova-clau-1' })).status, 409);
  check('restableix: token caducat', (await guest.req('PUT', W, { token: 'EXPTOKEN', password: 'nova-clau-1' })).status, 409);

  // Un enllaç nou anul·la l'anterior
  const rb2 = await adm2.req('POST', '/api/people/pbea/recovery');
  const tokB2 = rb2.json.url.split('/').pop();
  check('un enllaç nou anul·la el vell', (await guest.req('PUT', W, { token: tokB, password: 'nova-clau-1' })).status, 409);
  check('restableix amb l\'enllaç bo', (await guest.req('PUT', W, { token: tokB2, password: 'nova-clau-1' })).status, 200);
  check('restableix: un sol ús', (await guest.req('PUT', W, { token: tokB2, password: 'altra-clau-2' })).status, 409);
  check('la contrasenya vella ja no entra', (await nou().login('bea', 'secret-bea')).status, 401);
  check('la nova sí', (await nou().login('bea', 'nova-clau-1')).status, 200);

  // ── Codis de recuperació propis
  const C = '/api/account/recovery-codes';
  const codC = nou(); await codC.login('cod', 'secret-cod');
  check('codis: guest', [(await guest.req('GET', C)).status, (await guest.req('POST', C, { password: 'x' })).status], [401, 401]);
  check('codis: contrasenya errònia', (await codC.req('POST', C, { password: 'no' })).status, 403);
  check('codis: sense codis encara', (await codC.req('GET', C)).json, { restants: 0 });
  const gen = await codC.req('POST', C, { password: 'secret-cod' });
  const codis: string[] = gen.json.codes;
  check('codis: 8 amb format XXXXX-XXXXX', [gen.status, codis.length, codis.every((c) => /^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/.test(c)), new Set(codis).size], [201, 8, true, 8]);
  check('codis: queden 8', (await codC.req('GET', C)).json, { restants: 8 });
  check('codis: no es pot llegir el codi des de GET', JSON.stringify((await codC.req('GET', C)).json).includes(codis[0]), false);

  check('codi: usuari inexistent', (await guest.req('PUT', W, { username: 'no-hi-ha', code: codis[0], password: 'clau-codi-1' })).status, 403);
  const malCodi = await guest.req('PUT', W, { username: 'cod', code: 'AAAAA-AAAAA', password: 'clau-codi-1' });
  const usrMal = await guest.req('PUT', W, { username: 'no-hi-ha', code: codis[0], password: 'clau-codi-1' });
  check('codi: mateix error per a usuari inexistent i codi erroni', malCodi.json.error === usrMal.json.error, true);
  // Es tolera minúscules i sense guió
  const codiNet = codis[0].replace('-', '').toLowerCase();
  check('codi: valid (minúscules, sense guió)', (await guest.req('PUT', W, { username: 'cod', code: codiNet, password: 'clau-codi-1' })).status, 200);
  check('codi: un sol ús', (await guest.req('PUT', W, { username: 'cod', code: codis[0], password: 'clau-codi-2' })).status, 403);
  check('codi: queden 7', (await (async () => { const c = nou(); await c.login('cod', 'clau-codi-1'); return c.req('GET', C); })()).json, { restants: 7 });
  check('codi: la contrasenya nova entra', (await nou().login('cod', 'clau-codi-1')).status, 200);
  check('codi: la vella no', (await nou().login('cod', 'secret-cod')).status, 401);

  const c2 = nou(); await c2.login('cod', 'clau-codi-1');
  const gen2 = await c2.req('POST', C, { password: 'clau-codi-1' });
  check('codis nous anul·len els vells', (await guest.req('PUT', W, { username: 'cod', code: codis[1], password: 'clau-codi-3' })).status, 403);
  check('però els nous valen', (await guest.req('PUT', W, { username: 'cod', code: gen2.json.codes[0], password: 'clau-codi-3' })).status, 200);
  check('contrasenya massa curta amb codi', (await guest.req('PUT', W, { username: 'cod', code: gen2.json.codes[1], password: '123' })).status, 400);

  // ── Límits (al final: gasten els cubs)
  // Errors de codi per usuari: 5 i bloquejat
  let b429 = 0;
  for (let i = 0; i < 8; i++) if ((await guest.req('PUT', W, { username: 'lock', code: 'BBBBB-BBBBB', password: 'clau-x-1' })).status === 429) b429++;
  check('codis: bloquejat després de 5 errors per usuari', b429 >= 2, true);
  check('codis: ni amb un bon codi mentre dura el bloqueig', (await guest.req('PUT', W, { username: 'lock', code: gen2.json.codes[2], password: 'clau-x-1' })).status, 429);

  // Login: 5 errors a lock -> el 6è (fins i tot amb la bona) és 429 amb Retry-After
  for (let i = 0; i < 5; i++) await nou().login('lock', 'malament');
  const bloc = await nou().login('lock', 'secret-lock');
  check('login: bloquejat després de 5 errors', [bloc.status, bloc.retry], [429, '900']);
  check('login: un altre usuari des de la mateixa IP encara pot', (await nou().login('ana', 'secret-ana')).status, 200);
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('recovery-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
