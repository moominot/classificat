import { NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { inscripcionsObertes as inscripcionsObertesTorneig } from '@/lib/registrations';
import { db } from '@/db';
import { accounts, people, tournaments } from '@/db/schema';
import { getCurrentAccount, requireRole } from '@/lib/authz';
import { getBarrufConfig } from '@/lib/settings';
import { loadRegistre, type BarrufJugador } from '@/lib/barruf-registre';

/**
 * Cerca al registre de jugadors del BARRUF (docs/api.md), per vincular-los
 * en donar d'alta un inscrit. La lectura és pública riu amunt, però aquí es
 * manté darrere `requireRole` perquè és una eina de gestió, no un cercador
 * obert a qualsevol visitant. L'única excepció és el formulari d'inscripció:
 * amb `?torneig=<id>` d'una competició amb les inscripcions obertes, el
 * jugador hi pot cercar el seu nom.
 */

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!(await inscripcionsObertes(url.searchParams.get('torneig')))) {
    const guard = await requireRole('admin');
    if (guard.error) return guard.error;
  }

  const config = await getBarrufConfig();
  if (!config) {
    return NextResponse.json(
      { error: "La connexió amb el BARRUF no està configurada (menú del compte → Servidor)" },
      { status: 503 }
    );
  }

  const query = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  if (query.length < 2) return NextResponse.json([]);

  let registre: BarrufJugador[];
  try {
    registre = await loadRegistre(config.apiUrl);
  } catch {
    return NextResponse.json({ error: 'No s\'ha pogut contactar amb el BARRUF' }, { status: 502 });
  }

  const matches = registre.filter((j) => {
    if (j.nom.toLowerCase().includes(query)) return true;
    if (j.club?.toLowerCase().includes(query)) return true;
    return j.alies?.some((a) => a.toLowerCase().includes(query)) ?? false;
  });

  const trobats = matches.slice(0, 20);

  // Per als administradors: a qui (i si té compte) està vinculat cada jugador BARRUF.
  // El formulari públic d'inscripció no ho veu.
  const account = await getCurrentAccount();
  const vinculats = new Map<number, { nom: string; teCompte: boolean }>();
  if (account && account.role !== 'user' && trobats.length > 0) {
    const rows = await db
      .select({ numero: people.barrufNumero, nom: people.displayName, accountId: accounts.id })
      .from(people)
      .leftJoin(accounts, eq(accounts.personId, people.id))
      .where(inArray(people.barrufNumero, trobats.map((j) => j.numero)));
    for (const r of rows) {
      if (r.numero !== null) vinculats.set(r.numero, { nom: r.nom, teCompte: r.accountId !== null });
    }
  }

  return NextResponse.json(
    trobats.map((j) => ({
      numero: j.numero,
      nom: j.nom,
      club: j.club,
      barruf: j.barruf,
      categoria: j.categoria,
      estat: j.estat,
      vinculat: vinculats.get(j.numero) ?? null,
    }))
  );
}

async function inscripcionsObertes(tournamentId: string | null): Promise<boolean> {
  if (!tournamentId) return false;
  const [row] = await db
    .select({ status: tournaments.status, lateRegistration: tournaments.lateRegistration })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId));
  return row ? inscripcionsObertesTorneig(row) : false;
}
