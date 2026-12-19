/**
 * Proves HTTP: sol·licitud de compte d'un convidat, aprovació i invitació.
 *   DATA_DIR=/tmp/r SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/account-requests-http.test.ts seed
 *   DATA_DIR=/tmp/r SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/account-requests-http.test.ts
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
  await db.insert(s.people).values([
    { id: 'pa', displayName: 'Aina' }, { id: 'pb', displayName: 'Biel' }, { id: 'pc', displayName: 'Clara' },
    { id: 'pd', displayName: 'Dídac' }, { id: 'p2', displayName: 'Admin Dos' },
  ]);
  await db.insert(s.accounts).values([
    { id: 'acc-c', personId: 'pc', username: 'clara', passwordHash: hashPassword('secret1'), role: 'user' },
    { id: 'acc-2', personId: 'p2', username: 'adm2', passwordHash: hashPassword('secret2'), role: 'admin' },
  ]);
  await db.insert(s.tournaments).values([
    { id: 'TA', name: 'Camp A', slug: 'TA', ownerId: sa.id, visibility: DEFAULT_VISIBILITY, status: 'active' },
    { id: 'TB', name: 'Camp B', slug: 'TB', ownerId: 'acc-2', visibility: DEFAULT_VISIBILITY, status: 'active' },
  ]);
  await db.insert(s.entries).values([
    { id: 'eA', tournamentId: 'TA', personId: 'pa' }, { id: 'eB', tournamentId: 'TB', personId: 'pb' },
    { id: 'eC', tournamentId: 'TA', personId: 'pc' }, { id: 'eD', tournamentId: 'TA', personId: 'pd' },
  ]);
  await db.insert(s.invitations).values([
    { id: 'i-exp', token: 'EXPIRED', personId: 'pd', createdBy: sa.id, expiresAt: new Date(Date.now() - 86400000) },
    { id: 'i-used', token: 'USED', personId: 'pd', createdBy: sa.id, acceptedAt: new Date() },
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
  const admin = new Client(base); await admin.login('admin', process.env.SUPERADMIN_PASSWORD ?? 'x');
  const adm2 = new Client(base); await adm2.login('adm2', 'secret2');
  const clara = new Client(base); await clara.login('clara', 'secret1');
  const guest = new Client(base);
  const aina = new Client(base);
  const R = '/api/account-requests';
  const bodyOk = { entryId: 'eA', contact: '+34 600 000 000', message: 'Soc l\'Aina' };

  // Sense dispositiu identificat
  check('sense «Sóc jo»', (await guest.req('POST', R, bodyOk)).status, 403);
  check('identify', (await aina.req('POST', '/api/tournaments/TA/identify', { entryId: 'eA' })).status, 200);

  // Validació
  check('sense entryId', (await aina.req('POST', R, { contact: '123456' })).status, 400);
  check('contacte curt', (await aina.req('POST', R, { entryId: 'eA', contact: 'a' })).status, 400);
  check('contacte no text', (await aina.req('POST', R, { entryId: 'eA', contact: 5 })).status, 400);
  check('contacte llarg', (await aina.req('POST', R, { entryId: 'eA', contact: 'x'.repeat(201) })).status, 400);
  check('missatge llarg', (await aina.req('POST', R, { ...bodyOk, message: 'x'.repeat(501) })).status, 400);
  check('missatge no text', (await aina.req('POST', R, { ...bodyOk, message: 5 })).status, 400);
  check('inscripció no triada pel dispositiu', (await aina.req('POST', R, { ...bodyOk, entryId: 'eB' })).status, 403);
  check('inscripció inexistent', (await aina.req('POST', R, { ...bodyOk, entryId: 'zz' })).status, 403);
  check('amb sessió no cal', (await clara.req('POST', R, bodyOk)).status, 400);
  // Persona que ja té compte
  const dc = new Client(base); await dc.req('POST', '/api/tournaments/TA/identify', { entryId: 'eC' });
  check('ja té compte', (await dc.req('POST', R, { entryId: 'eC', contact: '123456' })).status, 409);

  // Crear i repetir
  check('crea', (await aina.req('POST', R, bodyOk)).status, 201);
  const rep = await aina.req('POST', R, bodyOk);
  check('repetida: no en crea una altra', [rep.status, rep.json.existent], [200, true]);

  // Perfil del convidat (HTML)
  const pg = await aina.html('/preferencies');
  check('perfil convidat: sol·licitud enviada', pg.text.includes('Sol·licitud enviada'), true);
  const pg2 = await guest.html('/preferencies');
  check('perfil convidat sense «Sóc jo»', pg2.text.includes('Sóc jo'), true);

  // Gestió: permisos i privadesa del contacte
  const L = '/api/tournaments/TA/account-requests';
  check('llista guest', (await guest.req('GET', L)).status, 401);
  check('llista user', (await clara.req('GET', L)).status, 403);
  check('llista admin d\'una altra competició', (await adm2.req('GET', L)).status, 403);
  const ll = (await admin.req('GET', L)).json;
  check('llista admin', [ll.length, ll[0].displayName, ll[0].contact, ll[0].status], [1, 'Aina', '+34 600 000 000', 'pending']);
  const rid = ll[0].id;
  const html = await admin.html('/campionat/TA/jugadors');
  check('la pàgina porta la sol·licitud però no el contacte', [html.text.includes('Sol·licituds de compte'), /600 000 000|600000000/.test(html.text)], [true, false]);
  check('acció no vàlida', (await admin.req('PATCH', `${L}/${rid}`, { action: 'x' })).status, 400);
  check('adm2 no pot aprovar', (await adm2.req('PATCH', `${L}/${rid}`, { action: 'approve' })).status, 403);
  check('sol·licitud inexistent', (await admin.req('PATCH', `${L}/zz`, { action: 'approve' })).status, 404);
  check('regenerar abans d\'aprovar', (await admin.req('PATCH', `${L}/${rid}`, { action: 'regenerate' })).status, 409);

  // Aprovar
  const ap = await admin.req('PATCH', `${L}/${rid}`, { action: 'approve' });
  check('aprova', [ap.status, typeof ap.json.url, ap.json.url?.startsWith('/invitacio/')], [200, 'string', true]);
  const tok1 = ap.json.url.split('/').pop();
  check('aprovar dues vegades', (await admin.req('PATCH', `${L}/${rid}`, { action: 'approve' })).status, 409);
  check('estat aprovat', (await admin.req('GET', L)).json[0].status, 'approved');
  check('el token no es torna a mostrar', JSON.stringify((await admin.req('GET', L)).json).includes(tok1), false);

  // Regenerar: l'enllaç vell deixa de valer
  const rg = await admin.req('PATCH', `${L}/${rid}`, { action: 'regenerate' });
  const tok2 = rg.json.url.split('/').pop();
  check('enllaç nou diferent', tok2 !== tok1, true);
  check('enllaç vell anul·lat', (await guest.req('GET', `/api/invitations?token=${tok1}`)).status, 404);

  // Invitació: informació
  const I = '/api/invitations';
  check('info vàlida', (await guest.req('GET', `${I}?token=${tok2}`)).json, { valid: true, displayName: 'Aina' });
  check('info sense token', (await guest.req('GET', I)).status, 404);
  check('info inventada', (await guest.req('GET', `${I}?token=nope`)).status, 404);
  check('info caducada', (await guest.req('GET', `${I}?token=EXPIRED`)).json, { valid: false, reason: 'expired' });
  check('info feta servir', (await guest.req('GET', `${I}?token=USED`)).json, { valid: false, reason: 'used' });

  // Invitació: acceptar
  check('contrasenya curta', (await guest.req('PUT', I, { token: tok2, username: 'aina', password: '123' })).status, 400);
  check('usuari curt', (await guest.req('PUT', I, { token: tok2, username: 'ai', password: 'secret12' })).status, 400);
  check('usuari amb espais', (await guest.req('PUT', I, { token: tok2, username: 'aina g', password: 'secret12' })).status, 400);
  check('usuari ja agafat', (await guest.req('PUT', I, { token: tok2, username: 'clara', password: 'secret12' })).status, 409);
  check('invitació caducada', (await guest.req('PUT', I, { token: 'EXPIRED', username: 'dd', password: 'secret12' })).status, 409);
  check('invitació ja feta servir', (await guest.req('PUT', I, { token: 'USED', username: 'dd', password: 'secret12' })).status, 409);
  check('invitació inventada', (await guest.req('PUT', I, { token: 'nope', username: 'dd', password: 'secret12' })).status, 404);
  const nova = new Client(base);
  check('crea el compte', (await nova.req('PUT', I, { token: tok2, username: 'aina', password: 'secret12' })).status, 201);
  const me = await nova.req('GET', '/api/account/profile');
  check('entra directament, amb la persona de sempre', [me.status, me.json.displayName, me.json.username, me.json.role], [200, 'Aina', 'aina', 'user']);
  check('token d\'un sol ús', (await guest.req('PUT', I, { token: tok2, username: 'aina2', password: 'secret12' })).status, 409);
  check('la sol·licitud queda enllestida', (await admin.req('GET', L)).json.length, 0);
  check('ja no pot tornar a sol·licitar', (await aina.req('POST', R, bodyOk)).status, 409);
  check('el compte nou té la inscripció', (await admin.req('GET', '/api/people?q=Aina&tournamentId=TA')).json.map((p: any) => [p.displayName, p.hasAccount, p.enrolled]), [['Aina', true, true]]);

  // Rebutjar (Dídac, un altre dispositiu)
  const dd = new Client(base); await dd.req('POST', '/api/tournaments/TA/identify', { entryId: 'eD' });
  check('Dídac sol·licita', (await dd.req('POST', R, { entryId: 'eD', contact: 'didac@x.cat' })).status, 201);
  const rid2 = (await admin.req('GET', L)).json[0].id;
  check('rebutja', (await admin.req('PATCH', `${L}/${rid2}`, { action: 'reject' })).status, 200);
  check('rebutjada no es pot aprovar', (await admin.req('PATCH', `${L}/${rid2}`, { action: 'approve' })).status, 409);
  check('rebutjada no surt a la llista', (await admin.req('GET', L)).json.length, 0);
  check('pot tornar-ho a provar', (await dd.req('POST', R, { entryId: 'eD', contact: 'didac@x.cat' })).status, 201);

  // Límit per dispositiu: només compten les peticions ben formades
  const dev = new Client(base);
  await dev.req('POST', '/api/tournaments/TA/identify', { entryId: 'eD' });
  const estats: number[] = [];
  for (let i = 0; i < 7; i++) estats.push((await dev.req('POST', R, { entryId: 'eD', contact: 'abc' })).status);
  check('límit per dispositiu (5 peticions vàlides al dia)', estats.filter((x) => x === 429).length, 2);
  // Un dispositiu nou no es veu afectat
  const dev3 = new Client(base);
  await dev3.req('POST', '/api/tournaments/TA/identify', { entryId: 'eD' });
  check('un altre dispositiu sí que pot', (await dev3.req('POST', R, { entryId: 'eD', contact: 'abc' })).status, 200);

  // Límit per IP (el darrer: gasta el cub)
  let rebut429 = false;
  for (let i = 0; i < 80 && !rebut429; i++) {
    const c = new Client(base);
    await c.req('POST', '/api/tournaments/TA/identify', { entryId: 'eD' });
    if ((await c.req('POST', R, { entryId: 'eD', contact: 'x@y.cat' })).status === 429) rebut429 = true;
  }
  check('límit d\'intents per IP', rebut429, true);
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('account-requests-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
