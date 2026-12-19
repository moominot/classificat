/**
 * Proves HTTP del perfil propi (dades, contrasenya, anonimització, vista de perfil).
 *   DATA_DIR=/tmp/a SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/account-http.test.ts seed
 *   DATA_DIR=/tmp/a SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/account-http.test.ts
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
  await db.insert(s.tournaments).values([
    { id: 'TA', name: 'Lliga Visible', slug: 'TA', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, status: 'active' },
    { id: 'TD', name: 'Esborrany Secret', slug: 'TD', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, status: 'draft' },
    { id: 'TB', name: 'Copa de Bea', slug: 'TB', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, status: 'active' },
  ]);
  await db.insert(s.people).values([
    { id: 'u1', displayName: 'Ana Jugadora', email: 'ana@x.cat', phone: '+34600000001', club: 'Club Ana', barrufNumero: 11, shareContact: true },
    { id: 'u2', displayName: 'Bea Jugadora' },
    { id: 'u3', displayName: 'Cris Admin' },
  ]);
  await db.insert(s.accounts).values([
    { id: 'c1', personId: 'u1', username: 'ana', passwordHash: hashPassword('secret1'), role: 'user' },
    { id: 'c2', personId: 'u2', username: 'bea', passwordHash: hashPassword('secret2'), role: 'user' },
    { id: 'c3', personId: 'u3', username: 'cris', passwordHash: hashPassword('secret3'), role: 'admin' },
  ]);
  await db.insert(s.entries).values([
    { id: 'ea', tournamentId: 'TA', personId: 'u1' },
    { id: 'ed', tournamentId: 'TD', personId: 'u1' },
    { id: 'eb', tournamentId: 'TB', personId: 'u2' },
  ]);
  console.log('seed ok');
}

class Client {
  cookies = new Map<string, string>();
  constructor(private base: string) {}
  private h(json = true) { return { ...(json ? { 'Content-Type': 'application/json' } : {}), Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') }; }
  private keep(res: Response) { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.cookies.set(kv.slice(0, i), kv.slice(i + 1)); } }
  async req(method: string, path: string, body?: unknown) {
    const res = await fetch(this.base + path, { method, headers: this.h(), body: body === undefined ? undefined : JSON.stringify(body) });
    this.keep(res);
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  }
  async html(path: string) { const res = await fetch(this.base + path, { headers: this.h(false) }); this.keep(res); return { status: res.status, text: await res.text() }; }
  login(u: string, p: string) { return this.req('POST', '/api/auth/login', { username: u, password: p }); }
}

async function run(base: string) {
  const ana = new Client(base); check('login ana', (await ana.login('ana', 'secret1')).status, 200);
  const bea = new Client(base); await bea.login('bea', 'secret2');
  const cris = new Client(base); await cris.login('cris', 'secret3');
  const guest = new Client(base);
  const P = '/api/account/profile';

  // Sense sessió
  check('GET guest', (await guest.req('GET', P)).status, 401);
  check('PATCH guest', (await guest.req('PATCH', P, { displayName: 'x' })).status, 401);
  check('password guest', (await guest.req('PUT', '/api/account/password', { current: 'a', next: 'bbbbbb' })).status, 401);
  check('anonymize guest', (await guest.req('POST', '/api/account/anonymize', { password: 'a' })).status, 401);

  // Lectura pròpia
  const me = (await ana.req('GET', P)).json;
  check('GET propi', [me.username, me.displayName, me.email, me.club, me.barrufNumero, me.role], ['ana', 'Ana Jugadora', 'ana@x.cat', 'Club Ana', 11, 'user']);
  check('GET no inclou hash', JSON.stringify(me).includes('passwordHash'), false);

  // Edició: validació
  check('buit', (await ana.req('PATCH', P, {})).status, 400);
  check('nom buit', (await ana.req('PATCH', P, { displayName: '  ' })).status, 400);
  check('nom no text', (await ana.req('PATCH', P, { displayName: 5 })).status, 400);
  check('nom massa llarg', (await ana.req('PATCH', P, { displayName: 'a'.repeat(101) })).status, 400);
  check('àlies massa llarg', (await ana.req('PATCH', P, { alias: 'a'.repeat(61) })).status, 400);
  check('correu invàlid', (await ana.req('PATCH', P, { email: 'no-es-correu' })).status, 400);
  check('correu massa llarg', (await ana.req('PATCH', P, { email: 'a'.repeat(200) + '@x.cat' })).status, 400);
  check('el BARRUF no es pot editar', (await ana.req('PATCH', P, { barrufNumero: 999 })).status, 400);
  // Edició: ok
  check('edita', (await ana.req('PATCH', P, { displayName: '  Ana G.  ', alias: 'Anita', club: '', email: 'nou@x.cat' })).status, 200);
  const me2 = (await ana.req('GET', P)).json;
  check('dades desades', [me2.displayName, me2.alias, me2.club, me2.email, me2.barrufNumero], ['Ana G.', 'Anita', null, 'nou@x.cat', 11]);
  check('esborrar correu', (await ana.req('PATCH', P, { email: '' })).status, 200);
  check('correu esborrat', (await ana.req('GET', P)).json.email, null);
  check('la de la Bea no ha canviat', (await bea.req('GET', P)).json.displayName, 'Bea Jugadora');

  // Vista de perfil (HTML)
  const pa = await ana.html('/preferencies');
  check('perfil: campionat propi visible', pa.text.includes('Lliga Visible'), true);
  check('perfil: esborrany no es mostra', pa.text.includes('Esborrany Secret'), false);
  check('perfil: no hi ha campionats aliens', pa.text.includes('Copa de Bea'), false);
  check('perfil: no porta el telèfon', /600000001|\+34600/.test(pa.text), false);
  const pg = await guest.html('/preferencies');
  check('convidat: sense campionats ni formularis', [pg.status, pg.text.includes('Lliga Visible'), pg.text.includes('Les meves dades')], [200, false, false]);
  check('convidat veu com demanar compte o entrar', [pg.text.includes('Sóc jo'), pg.text.includes('Ja tinc compte: entra')], [true, true]);
  // Dispositiu «Sóc jo»: només lectura del que ha triat
  const dev = new Client(base);
  check('identify', (await dev.req('POST', '/api/tournaments/TB/identify', { entryId: 'eb' })).status, 200);
  const pd = await dev.html('/preferencies');
  check('dispositiu: veu el seu campionat, sense editar', [pd.text.includes('Copa de Bea'), pd.text.includes('Les meves dades'), pd.text.includes('Lliga Visible')], [true, false, false]);

  // Contrasenya
  const W = '/api/account/password';
  check('pw: falten camps', (await bea.req('PUT', W, { current: 'secret2' })).status, 400);
  check('pw: curta', (await bea.req('PUT', W, { current: 'secret2', next: '123' })).status, 400);
  check('pw: igual', (await bea.req('PUT', W, { current: 'secret2', next: 'secret2' })).status, 400);
  check('pw: actual incorrecta', (await bea.req('PUT', W, { current: 'malament', next: 'nova1234' })).status, 403);
  check('pw: ok', (await bea.req('PUT', W, { current: 'secret2', next: 'nova1234' })).status, 200);
  check('pw: la vella ja no entra', (await new Client(base).login('bea', 'secret2')).status, 401);
  check('pw: la nova entra', (await new Client(base).login('bea', 'nova1234')).status, 200);

  // Anonimització
  const Z = '/api/account/anonymize';
  check('anon: admin no pot', (await cris.req('POST', Z, { password: 'secret3' })).status, 403);
  check('anon: sense contrasenya', (await ana.req('POST', Z, {})).status, 403);
  check('anon: contrasenya errònia', (await ana.req('POST', Z, { password: 'xxx' })).status, 403);
  check('anon: ok', (await ana.req('POST', Z, { password: 'secret1' })).status, 200);
  check('anon: ja no hi ha sessió', (await ana.req('GET', P)).status, 401);
  check('anon: el compte ja no entra', (await new Client(base).login('ana', 'secret1')).status, 401);
  const admin = new Client(base); await admin.login('admin', process.env.SUPERADMIN_PASSWORD ?? 'x');
  const an = (await admin.req('GET', '/api/people?q=anònim&tournamentId=TA')).json;
  check('anon: persona anònima amb la inscripció', [an.length, an[0]?.displayName, an[0]?.enrolled, an[0]?.hasAccount, an[0]?.barrufNumero], [1, 'Jugador anònim', true, false, null]);
  check('anon: el nom antic ha desaparegut', (await admin.req('GET', '/api/people?q=Ana')).json.length, 0);
  check('anon: el telèfon ha desaparegut', (await admin.req('GET', '/api/tournaments/TA/entries/ea/contact')).json, { phone: null, whatsapp: null });
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('account-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
