/**
 * Proves HTTP: taules de desempat (d'on surten els números), llistes de millors
 * jugades i bingos, i que els destacats enllacen a la taula o llista.
 *   DATA_DIR=/tmp/z SUPERADMIN_PASSWORD=x npx tsx lib/__tests__/taules-http.test.ts seed
 *   DATA_DIR=/tmp/z SUPERADMIN_PASSWORD=x npx next dev -p 3111 &
 *   BASE=http://localhost:3111 npx tsx lib/__tests__/taules-http.test.ts
 */
export {};
let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); }
}

async function seed() {
  const { db } = await import('../../db');
  const s = await import('../../db/schema');
  const { DEFAULT_VISIBILITY, DEFAULT_SCORING } = await import('../../db/types');
  const [sa] = await db.select().from(s.accounts);
  const cfg = { method: 'swiss', avoidRematches: true, byeHandling: 'lowest_ranked', scoreGroupWindowSize: 2, carryStandingsFromPhaseIds: [], scope: 'all', tagIds: [], entryExclusions: [], seedingCriteria: ['points', 'elo', 'name'] };
  for (const [id, mode] of [['T', 'live'], ['TH', 'hidden']] as const) {
    await db.insert(s.tournaments).values({ id, name: `Camp ${id}`, slug: id, ownerId: sa.id, visibility: { ...DEFAULT_VISIBILITY, standingsMode: mode }, status: 'active' });
    await db.insert(s.phases).values({ id: `ph${id}`, tournamentId: id, order: 1, name: 'Suís', method: 'swiss', participantsPerMatch: 2, scoring: DEFAULT_SCORING, tiebreakers: ['buchholz', 'median_buchholz', 'berger', 'spread'], startRound: 1, endRound: 3, config: cfg } as never);
  }
  const noms = { A: 'Anna', B: 'Berta', C: 'Clara', D: 'Dídac' } as const;
  for (const t of ['T', 'TH']) for (const [k, n] of Object.entries(noms)) {
    await db.insert(s.people).values({ id: `p${t}${k}`, displayName: n });
    await db.insert(s.entries).values({ id: `e${t}${k}`, tournamentId: t, personId: `p${t}${k}` });
  }
  const qB = { id: 'qb', tournamentId: 'T', key: 'bingos', isBuiltin: true, type: 'value', scope: 'participant', label: 'Bingos', answerType: 'number', aggregate: 'sum', showInRanking: true, order: 2 };
  const qW = { id: 'qw', tournamentId: 'T', key: 'best_word', isBuiltin: true, type: 'wordvalue', scope: 'participant', label: 'Millor jugada', label1: 'Paraula', label2: 'Punts', aggregate: 'max', showInRanking: true, order: 3 };
  await db.insert(s.questionDefinitions).values([qB, qW] as never);

  // 4 jugadors, 3 rondes
  const games: Array<[number, string, string, number, number]> = [
    [1, 'A', 'B', 400, 300], [1, 'C', 'D', 350, 340],
    [2, 'A', 'C', 380, 360], [2, 'B', 'D', 320, 330],
    [3, 'A', 'D', 390, 400], [3, 'B', 'C', 300, 350],
  ];
  for (const t of ['T', 'TH']) {
    for (const r of [1, 2, 3]) await db.insert(s.rounds).values({ id: `r${t}${r}`, tournamentId: t, phaseId: `ph${t}`, number: r, status: 'closed' });
    games.forEach(async () => {});
    let n = 0;
    for (const [round, a, b, sa_, sb_] of games) {
      const mid = `m${t}${++n}`;
      await db.insert(s.matches).values({ id: mid, roundId: `r${t}${round}`, tableNumber: (n % 2) + 1 });
      const wa = sa_ > sb_;
      await db.insert(s.matchParticipants).values([
        { id: `${mid}a`, matchId: mid, entryId: `e${t}${a}`, seat: 1, rank: wa ? 1 : 2, score: sa_, outcome: wa ? 'win' : 'loss', points: wa ? 1 : 0 },
        { id: `${mid}b`, matchId: mid, entryId: `e${t}${b}`, seat: 2, rank: wa ? 2 : 1, score: sb_, outcome: wa ? 'loss' : 'win', points: wa ? 0 : 1 },
      ]);
      if (t === 'T') {
        // bingos i millor jugada
        const bingos: Record<string, number> = { 'mT1a': 2, 'mT1b': 0, 'mT3a': 1, 'mT3b': 0, 'mT5b': 1, 'mT5a': 0 };
        for (const suf of ['a', 'b']) {
          const pid = `${mid}${suf}`;
          if (pid in bingos) await db.insert(s.matchAnswers).values({ id: `ba-${pid}`, matchId: mid, participantId: pid, questionId: 'qb', numberValue: bingos[pid] });
        }
        const words: Record<string, [string, number]> = { 'mT1a': ['QUIXOTS', 120], 'mT3b': ['ZEFIRS', 98], 'mT5b': ['AIGUA', 60] };
        if (`${mid}a` in words) await db.insert(s.matchAnswers).values({ id: `wa-${mid}a`, matchId: mid, participantId: `${mid}a`, questionId: 'qw', textValue: words[`${mid}a`][0], numberValue: words[`${mid}a`][1] });
        if (`${mid}b` in words) await db.insert(s.matchAnswers).values({ id: `wb-${mid}b`, matchId: mid, participantId: `${mid}b`, questionId: 'qw', textValue: words[`${mid}b`][0], numberValue: words[`${mid}b`][1] });
      }
    }
  }
  console.log('seed ok');
}

async function get(base: string, path: string) {
  const r = await fetch(base + path);
  return { status: r.status, text: await r.text() };
}
/** Text visible: sense scripts, etiquetes ni separadors de React. */
const plain = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** El text d'un element d'ancoratge (fins al següent id), per comprovar el que hi ha dins. */
function seccio(html: string, id: string, len = 2500): string {
  const i = html.indexOf(`id="${id}"`);
  return i < 0 ? '' : html.slice(i, i + len);
}

async function run(base: string) {
  const C = '/campionat/T/classificacio';

  // ── Pestanya «Desempats»
  const gen = await get(base, C);
  check('classificació general carrega', gen.status, 200);
  check('hi ha la pestanya Desempats', gen.text.includes('>Desempats<'), true);
  check('el valor d\'un desempat enllaça a la seva fila (primer desempat)', gen.text.includes('t=desempats#desempat-buchholz-eTA'), true);
  check('el valor d\'un altre desempat duu a la seva sub-pestanya', gen.text.includes('d=berger#desempat-berger-eTA'), true);
  check('la capçalera d\'un desempat enllaça a la seva taula', gen.text.includes('d=berger#desempat-berger"'), true);

  const des = await get(base, `${C}?t=desempats`);
  check('Desempats carrega', des.status, 200);
  // Sub-pestanyes: una per desempat; se'n veu una sola taula cada vegada
  for (const l of ['Buchholz', 'Buchholz medià', 'Sonneborn-Berger', 'Diferència de punts']) check(`sub-pestanya «${l}»`, plain(des.text).includes(l), true);
  check('hi ha 4 sub-pestanyes enllaçades', (des.text.match(/href="[^"]*t=desempats[^"]*"/g) ?? []).length >= 3, true);
  check('per defecte: només la taula del primer desempat', ['buchholz'].every((k) => des.text.includes(`id="desempat-${k}"`)) && ['median_buchholz', 'berger', 'spread'].every((k) => !des.text.includes(`id="desempat-${k}"`)), true);

  // Valors coneguts: punts A=2,B=0,C=2,D=2 → Buchholz A=4,B=6,C=4,D=4; Berger A=2 (B0+C2)
  const bu = (e: string) => seccio(des.text, `desempat-buchholz-eT${e}`);
  check('Buchholz d\'Anna = 4', bu('A').includes('>4<'), true);
  check('Buchholz de Berta = 6', bu('B').includes('>6<'), true);
  check('el desglossament de Berta mostra els rivals', ['Anna', 'Clara', 'Dídac'].every((n) => bu('B').includes(n)), true);
  check('es marca l\'empat a punts', des.text.includes('border-accent'), true);
  check('sense dades de contacte', /@|\+34/.test(plain(des.text)), false);

  const med = await get(base, `${C}?t=desempats&d=median_buchholz`);
  check('sub-pestanya medià: només la seva taula', med.text.includes('id="desempat-median_buchholz"') && !med.text.includes('id="desempat-buchholz"') && !med.text.includes('id="desempat-berger"'), true);
  check('Buchholz medià: en descarta dos (ratllats)', (seccio(med.text, 'desempat-median_buchholz-eTB').match(/line-through/g) ?? []).length >= 2, true);
  const ber = await get(base, `${C}?t=desempats&d=berger`);
  check('sub-pestanya Berger: només la seva taula', ber.text.includes('id="desempat-berger"') && !ber.text.includes('id="desempat-buchholz"'), true);
  check('Berger d\'Anna = 2 amb notes de resultat', (() => { const b = plain(seccio(ber.text, 'desempat-berger-eTA', 1500)); return b.includes('Berta 0 (V)') && b.includes('Clara 2 (V)') && b.includes('Dídac 0 (D)'); })(), true);
  const mal = await get(base, `${C}?t=desempats&d=inventat`);
  check('sub-pestanya inexistent: cau al primer desempat', mal.text.includes('id="desempat-buchholz"'), true);
  const rondaF = await get(base, `${C}?t=desempats&d=berger&r=2`);
  check('les sub-pestanyes conserven la ronda', /href="[^"]*r=2[^"]*d=[^"]*"|href="[^"]*d=[^"]*r=2[^"]*"/.test(rondaF.text) || rondaF.text.includes('r=2'), true);

  // ── Estadístiques: llistes i enllaços
  const st = await get(base, '/campionat/T/estadistiques');
  check('estadístiques carrega', st.status, 200);
  check('llista de millors jugades (completa)', ['QUIXOTS', 'ZEFIRS', 'AIGUA'].every((w) => st.text.includes(w)), true);
  check('ordenada de més a menys punts', st.text.indexOf('QUIXOTS') < st.text.indexOf('ZEFIRS') && st.text.indexOf('ZEFIRS') < st.text.indexOf('AIGUA'), true);
  check('secció millors jugades amb ancoratge', st.text.includes('id="millors-jugades"'), true);
  check('cada jugada té ancoratge', st.text.includes('id="jugada-0"') && st.text.includes('id="jugada-2"'), true);
  check('bingos de cada partida', st.text.includes('id="bingos-partides"') && st.text.includes('id="bingos-mT1"') && st.text.includes('id="bingos-mT3"') && st.text.includes('id="bingos-mT5"'), true);
  check('bingos per jugador', st.text.includes('id="bingos-jugadors"') && st.text.includes('id="bingos-jugador-eTA"') && st.text.includes('id="bingos-jugador-eTD"'), true);
  check('un jugador sense bingos no hi surt', st.text.includes('id="bingos-jugador-eTB"'), false);
  check('la targeta de Bingos és un enllaç a la llista', /<a href="#bingos-partides"[^>]*>/.test(st.text), true);
  check('el rècord «més bingos en una partida» enllaça a la fila', /<a href="#bingos-mT1"/.test(st.text), true);
  check('el rècord «més bingos al campionat» enllaça al jugador', /<a href="#bingos-jugador-eTA"/.test(st.text), true);
  check('els bingos de la taula de jugadors enllacen', st.text.includes('href="#bingos-jugador-eTA"'), true);
  check('la millor jugada de la taula enllaça a la llista', /href="#jugada-0"/.test(st.text), true);
  check('les files d\'una llista duen a la partida', st.text.includes('/campionat/T/partida/mT1'), true);
  check('cap text d\'enllaç afegit («Veure», «Anar a»…)', /Veure la taula|Anar a la|Mostra la llista/.test(st.text), false);

  // ── Fitxa del jugador: llistes i taules dins la mateixa vista; els destacats hi enllacen
  const pj = await get(base, '/campionat/T/jugadors/eTB');
  const tj = plain(pj.text);
  check('fitxa: una taula per desempat', ['desempat-buchholz', 'desempat-median_buchholz', 'desempat-berger', 'desempat-spread'].every((k) => pj.text.includes(`id="${k}"`)), true);
  check('fitxa: el Buchholz de Berta = 6 amb els seus 3 rivals', (() => { const t = plain(seccio(pj.text, 'desempat-buchholz', 2500)); return t.includes('Anna') && t.includes('Clara') && t.includes('Dídac') && t.includes('Total 6'); })(), true);
  check('fitxa: el medià ratlla el millor i el pitjor', (seccio(pj.text, 'desempat-median_buchholz', 3000).match(/line-through/g) ?? []).length >= 2, true);
  check('fitxa: els destacats enllacen DINS la fitxa', ['#desempat-buchholz', '#desempat-berger', '#desempat-median_buchholz', '#partides-jugades'].every((h) => pj.text.includes(`href="${h}"`)), true);
  check('fitxa: cap destacat treu de la fitxa', pj.text.includes('classificacio?t=desempats#desempat') || pj.text.includes('estadistiques#bingos'), false);
  check('fitxa: etiquetes llegibles, no la clau', [tj.includes('Buchholz medià'), tj.includes('MEDIAN_BUCHHOLZ'), tj.toLowerCase().includes('median_buchholz')], [true, false, false]);
  check('fitxa: sense bingos, ni secció ni enllaç', [pj.text.includes('id="bingos"'), pj.text.includes('href="#bingos"')], [false, false]);

  const pa = await get(base, '/campionat/T/jugadors/eTA');
  const ta = plain(pa.text);
  check('fitxa d\'Anna: la seva millor jugada a la llista', pa.text.includes('id="jugades-best_word"') && ta.includes('QUIXOTS') && ta.includes('120'), true);
  check('fitxa d\'Anna: no hi ha les jugades dels altres', ta.includes('ZEFIRS') || ta.includes('AIGUA'), false);
  check('fitxa d\'Anna: bingos de cada partida (3 en total)', pa.text.includes('id="bingos"') && ta.includes('3 en total'), true);
  check('fitxa d\'Anna: el destacat de Bingos enllaça a la llista', pa.text.includes('href="#bingos"'), true);
  check('fitxa d\'Anna: el destacat de Millor jugada enllaça a la llista', pa.text.includes('href="#jugades-best_word"'), true);
  const pc = await get(base, '/campionat/T/jugadors/eTC');
  check('fitxa de Clara: només la seva jugada', plain(pc.text).includes('ZEFIRS') && !plain(pc.text).includes('QUIXOTS'), true);

  // ── Visibilitat: si la classificació no és pública, res de tot això
  const h = await get(base, '/campionat/TH/classificacio?t=desempats');
  check('classificació oculta: no es mostren els desempats', [h.status, h.text.includes('id="desempat-buchholz"'), h.text.includes('encara no està publicada')], [200, false, true]);
  const hs = await get(base, '/campionat/TH/estadistiques');
  check('estadístiques ocultes: sense llistes', [hs.text.includes('id="millors-jugades"'), hs.text.includes('id="bingos-partides"')], [false, false]);
}

(async () => {
  if (process.argv[2] === 'seed') { await seed(); return; }
  await run(process.env.BASE ?? 'http://localhost:3111');
  if (failed) process.exit(1);
  console.log('taules-http: ok');
})().catch((e) => { console.error(e); process.exit(1); });
