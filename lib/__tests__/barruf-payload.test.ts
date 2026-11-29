/**
 * Tests del cos que s'envia al BARRUF (camps opcionals presents i absents).
 * Executa amb: npx tsx lib/__tests__/barruf-payload.test.ts
 */

import { composePayload, publicUrl, type PayloadInput } from '../barruf-payload';

let failed = 0;

function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FALLA ${name}\n    obtingut: ${JSON.stringify(got)}\n    esperat:  ${JSON.stringify(want)}`);
  }
}

const Q = (key: string, type: string, extra: Partial<PayloadInput['questions'][number]> = {}) => ({
  id: `q-${key}`, key, isBuiltin: true, type, scope: 'participant', label: key, answerType: null, ...extra,
});

const base = (over: Partial<PayloadInput> = {}): PayloadInput => ({
  tournament: { slug: 'cs-1', name: 'Campionat', status: 'active' },
  extra: { data: '2026-11-28' },
  plannedRounds: 5,
  entries: [
    { id: 'A', displayName: 'Anna', barrufNumero: 11 },
    { id: 'B', displayName: 'Biel', barrufNumero: null },
  ],
  rounds: [{ id: 'r1', number: 1 }],
  matches: [{ id: 'm1', roundId: 'r1', tableNumber: 1, location: null, comments: null }],
  participants: [
    { id: 'pa', matchId: 'm1', entryId: 'A', seat: 0, score: 400, rank: 1, outcome: 'win' },
    { id: 'pb', matchId: 'm1', entryId: 'B', seat: 1, score: 350, rank: 2, outcome: 'loss' },
  ],
  questions: [],
  answers: [],
  ...over,
});

console.log('\n=== Sense dades opcionals: el cos de sempre ===');
{
  const { payload } = composePayload(base());
  check('camps de la partida', payload.partides[0], { ronda: 1, jugador_1: 'A', jugador_2: 'B', punts_1: 400, punts_2: 350, dades: { taula: 1 } });
  check('participants amb numero només si n\'hi ha', payload.participants, [{ id: 'A', nom: 'Anna', numero: 11 }, { id: 'B', nom: 'Biel' }]);
  check('sense campionat.dades', 'dades' in payload.campionat, false);
  check('acabat fals si no ha acabat', payload.campionat.acabat, false);
}

console.log('\n=== campionat.acabat i campionat.dades ===');
{
  const fin = composePayload(base({ tournament: { slug: 's', name: 'N', status: 'finished' } }));
  check('acabat només en finished', fin.payload.campionat.acabat, true);
  for (const status of ['draft', 'registration', 'active']) {
    check(`acabat fals amb ${status}`, composePayload(base({ tournament: { slug: 's', name: 'N', status } })).payload.campionat.acabat, false);
  }
  const amb = composePayload(base({
    tournament: { slug: 's', name: 'N', status: 'active', location: 'Manacor', startDate: '2026-11-28', endDate: '', info: '  Reglament  ' },
  }));
  check('només els camps que existeixen', amb.payload.campionat.dades, { lloc: 'Manacor', data_inici: '2026-11-28', informacio: 'Reglament' });
}

console.log('\n=== Millor jugada amb lletra especial ===');
{
  const input = base({
    questions: [Q('best_letter_word', 'wordvalue')],
    answers: [
      { matchId: 'm1', participantId: 'pa', questionId: 'q-best_letter_word', textValue: 'ÇAÇA', numberValue: 40, imageUrl: null },
    ],
  });
  const p = composePayload(input).payload.partides[0];
  check('mot_lletra_1 i punts_lletra_1', [p.mot_lletra_1, p.punts_lletra_1], ['ÇAÇA', 40]);
  check('res per al jugador sense resposta', [p.mot_lletra_2, p.punts_lletra_2], [undefined, undefined]);
  const sense = composePayload(base({ questions: [Q('best_letter_word', 'wordvalue')] })).payload.partides[0];
  check('sense resposta no hi ha cap camp', 'mot_lletra_1' in sense, false);
}

console.log('\n=== Resultat sense puntuació ===');
{
  const sensePunts = (o1: string | null, o2: string | null, r1: number | null = null, r2: number | null = null) =>
    composePayload(base({
      participants: [
        { id: 'pa', matchId: 'm1', entryId: 'A', seat: 0, score: null, rank: r1, outcome: o1 },
        { id: 'pb', matchId: 'm1', entryId: 'B', seat: 1, score: null, rank: r2, outcome: o2 },
      ],
    })).payload.partides;
  check('victòria → 1', sensePunts('win', 'loss')[0].resultat_1, 1);
  check('taules → 0.5', sensePunts('draw', 'draw')[0].resultat_1, 0.5);
  check('derrota → 0', sensePunts('loss', 'win')[0].resultat_1, 0);
  check('sense punts_1', 'punts_1' in sensePunts('win', 'loss')[0], false);
  check('només rànquing: 1r contra 2n → 1', sensePunts(null, null, 1, 2)[0].resultat_1, 1);
  check('sense cap resultat: es salta', sensePunts(null, null).length, 0);
}

console.log('\n=== Byes, equips i enllaços ===');
{
  const bye = composePayload(base({
    matches: [{ id: 'm2', roundId: 'r1', tableNumber: 2, location: null, comments: null }],
    participants: [{ id: 'pa', matchId: 'm2', entryId: 'A', seat: 0, score: null, rank: 1, outcome: 'bye' }],
  }));
  check('bye = jugador_2 null', bye.payload.partides[0], { ronda: 1, jugador_1: 'A', jugador_2: null });

  const equips = composePayload(base({
    participants: [
      { id: 'p1', matchId: 'm1', entryId: 'A', seat: 0, score: 1, rank: 1, outcome: null },
      { id: 'p2', matchId: 'm1', entryId: 'B', seat: 1, score: 1, rank: 1, outcome: null },
      { id: 'p3', matchId: 'm1', entryId: 'C', seat: 2, score: 1, rank: 1, outcome: null },
    ],
  }));
  check('partides de més de 2 s\'ometen', [equips.payload.partides.length, equips.partidesOmeses], [0, 1]);

  const answers = [{ matchId: 'm1', participantId: null, questionId: 'q-sheet_image', textValue: null, numberValue: null, imageUrl: '/uploads/score-sheets/x.jpg' }];
  const questions = [Q('sheet_image', 'image', { scope: 'match' })];
  const sense = composePayload(base({ questions, answers })).payload.partides[0];
  check('sense adreça pública no s\'envia la ruta interna', (sense.dades as Record<string, unknown>).full, undefined);
  const amb = composePayload(base({ questions, answers, baseUrl: 'https://c.exemple.cat/' })).payload.partides[0];
  check('amb adreça pública, URL absoluta', (amb.dades as Record<string, unknown>).full, 'https://c.exemple.cat/uploads/score-sheets/x.jpg');
  check('publicUrl respecta les URL absolutes', publicUrl('https://x.cat/a.jpg', null), 'https://x.cat/a.jpg');
}

console.log('\n=== dades de la partida: màx. 10.000 caràcters ===');
{
  const llarg = composePayload(base({
    matches: [{ id: 'm1', roundId: 'r1', tableNumber: 1, location: null, comments: 'x'.repeat(20_000) }],
  })).payload.partides[0];
  check('el comentari es retalla', JSON.stringify(llarg.dades).length <= 10_000, true);
}

console.log(failed === 0 ? '\nTot correcte.' : `\n${failed} errors.`);
process.exit(failed === 0 ? 0 : 1);
