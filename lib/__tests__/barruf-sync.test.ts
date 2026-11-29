/**
 * Tests de les regles de l'enviament programat al BARRUF.
 * Executa amb: npx tsx lib/__tests__/barruf-sync.test.ts
 */

import { backoffMinutes, classifyStatus, decideSend, hashBody, isDue, MAX_RETRIES } from '../barruf-sync-core';

let failed = 0;

function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FALLA ${name}\n    obtingut: ${JSON.stringify(got)}\n    esperat:  ${JSON.stringify(want)}`);
  }
}

console.log('\n=== Enviar o no segons el hash ===');
{
  const h = hashBody('{"a":1}');
  check('el hash és estable', h, hashBody('{"a":1}'));
  check('un canvi canvia el hash', h === hashBody('{"a":2}'), false);
  check('cos nou → envia', decideSend({ hash: h, lastHash: null, failedHash: null, force: false }), { send: true });
  check('cos igual a l\'últim → no envia', decideSend({ hash: h, lastHash: h, failedHash: null, force: false }), { send: false, reason: 'unchanged' });
  check('cos diferent de l\'últim → envia', decideSend({ hash: h, lastHash: 'altre', failedHash: null, force: false }), { send: true });
  check('manual (force) envia encara que sigui igual', decideSend({ hash: h, lastHash: h, failedHash: null, force: true }), { send: true });
  check('cos que ja es va rebutjar → no es reintenta', decideSend({ hash: h, lastHash: null, failedHash: h, force: false }), { send: false, reason: 'rejected_before' });
}

console.log('\n=== Classificació de la resposta ===');
{
  check('202 → ok', classifyStatus(202), 'ok');
  check('401 → auth', classifyStatus(401), 'auth');
  check('422 → invalid', classifyStatus(422), 'invalid');
  check('400 → invalid', classifyStatus(400), 'invalid');
  check('413 → too_large', classifyStatus(413), 'too_large');
  check('500 → retry', classifyStatus(500), 'retry');
  check('502 → retry', classifyStatus(502), 'retry');
}

console.log('\n=== Espera creixent i màxim de reintents ===');
{
  check('1, 2, 4, 8, 16 minuts', [1, 2, 3, 4, 5].map(backoffMinutes), [1, 2, 4, 8, 16]);
  check('màxim 5 reintents', MAX_RETRIES, 5);
}

console.log('\n=== Toca enviar? ===');
{
  const base = { enabled: true, paused: null, nextAttemptAt: 1000, finalSent: false } as const;
  check('abans d\'hora no', isDue(base, 'active', 999), false);
  check('a l\'hora sí', isDue(base, 'active', 1000), true);
  check('desactivat no', isDue({ ...base, enabled: false }, 'active', 5000), false);
  check('aturat per clau no', isDue({ ...base, paused: 'auth' }, 'active', 5000), false);
  check('en acabar: darrer enviament encara que no sigui l\'hora', isDue(base, 'finished', 0), true);
  check('en acabar, ja fet: res més', isDue({ ...base, finalSent: true }, 'finished', 5000), false);
}

console.log(failed === 0 ? '\nTot correcte.' : `\n${failed} errors.`);
process.exit(failed === 0 ? 0 : 1);
