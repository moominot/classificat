/** Executa amb: npx tsx lib/__tests__/phone.test.ts */
import { normalizePhone, whatsappUrl } from '../phone';

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`✗ ${name}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); }
}

check('buit', normalizePhone('  '), { ok: true, value: null });
check('null', normalizePhone(null), { ok: true, value: null });
check('espais', normalizePhone('+34 612 345 678'), { ok: true, value: '+34612345678' });
check('00', normalizePhone('0034-612.345.678'), { ok: true, value: '+34612345678' });
check('sense prefix', normalizePhone('612345678').ok, false);
check('massa curt', normalizePhone('+3461').ok, false);
check('massa llarg', normalizePhone('+1234567890123456').ok, false);
check('lletres', normalizePhone('+34abc123456').ok, false);
check('no text', normalizePhone(612345678).ok, false);
check('wa', whatsappUrl('+34612345678'), 'https://wa.me/34612345678');
check('wa invàlid', whatsappUrl('612345678'), null);
check('wa buit', whatsappUrl(null), null);

if (failed) process.exit(1);
console.log('phone: ok');
