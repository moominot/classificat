import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { accounts, people } from '@/db/schema';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { bloquejat, clauClient, netejaErrors, registraError } from '@/lib/rate-limit';
import { getSession } from '@/lib/authz';

// Hash fals: comprovar-lo quan l'usuari no existeix fa que tardi igual i no revela quins usuaris hi ha.
const HASH_FALS = hashPassword('contrasenya-que-no-existeix');

const FINESTRA = 15 * 60 * 1000;
const MAX_PER_USUARI = 5;
const MAX_PER_IP = 30;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { username, password } = body;

  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Cal usuari i contrasenya' }, { status: 400 });
  }

  // Límit d'intents **fallits** per IP+usuari i per IP (la sessió és pública per Internet).
  const ip = clauClient(req);
  const kUsuari = `login:${ip}:${username.trim().toLowerCase()}`;
  const kIp = `login:${ip}`;
  if (bloquejat(kUsuari, MAX_PER_USUARI) || bloquejat(kIp, MAX_PER_IP)) {
    return NextResponse.json(
      { error: 'Massa intents fallits: torna-ho a provar d’aquí 15 minuts' },
      { status: 429, headers: { 'Retry-After': String(15 * 60) } }
    );
  }

  const [account] = await db
    .select({
      id: accounts.id,
      personId: accounts.personId,
      passwordHash: accounts.passwordHash,
      role: accounts.role,
      isActive: accounts.isActive,
      displayName: people.displayName,
    })
    .from(accounts)
    .innerJoin(people, eq(people.id, accounts.personId))
    .where(eq(accounts.username, username));

  const correcte = verifyPassword(password, account?.passwordHash ?? HASH_FALS);
  if (!account || !account.isActive || !correcte) {
    registraError(kUsuari, FINESTRA);
    registraError(kIp, FINESTRA);
    return NextResponse.json({ error: 'Usuari o contrasenya incorrectes' }, { status: 401 });
  }
  netejaErrors(kUsuari);

  const session = await getSession();
  session.accountId = account.id;
  session.personId = account.personId;
  session.role = account.role;
  session.displayName = account.displayName;
  await session.save();

  return NextResponse.json({ ok: true, role: account.role });
}
