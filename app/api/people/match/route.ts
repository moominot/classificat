import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { accounts, entries, people } from '@/db/schema';
import { requireRole } from '@/lib/authz';
import { normalitzaNom } from '@/lib/people-match';

/**
 * POST { names: string[], tournamentId? } — Per a cada nom, les persones del
 * registre amb **exactament** el mateix nom (sense accents ni majúscules).
 *
 * És un suggeriment per evitar duplicats en importar: mai fusiona res. Només
 * mostra nom, club i si té compte (cap dada de contacte).
 */
export async function POST(req: Request) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.names) || body.names.length > 1000 || !body.names.every((n: unknown) => typeof n === 'string')) {
    return NextResponse.json({ error: 'Llista de noms no vàlida' }, { status: 400 });
  }
  const tournamentId: string | null = typeof body.tournamentId === 'string' ? body.tournamentId : null;

  const wanted = new Set<string>((body.names as string[]).map(normalitzaNom).filter(Boolean));
  if (wanted.size === 0) return NextResponse.json({ matches: {} });

  const all = await db
    .select({ id: people.id, displayName: people.displayName, club: people.club, accountId: accounts.id })
    .from(people)
    .leftJoin(accounts, eq(accounts.personId, people.id));

  const hits = all.filter((p) => wanted.has(normalitzaNom(p.displayName)));
  const enrolled = new Set<string>();
  if (tournamentId && hits.length > 0) {
    const ja = await db
      .select({ personId: entries.personId })
      .from(entries)
      .where(and(eq(entries.tournamentId, tournamentId), inArray(entries.personId, hits.map((h) => h.id))));
    for (const e of ja) enrolled.add(e.personId);
  }

  const matches: Record<string, { id: string; displayName: string; club: string | null; hasAccount: boolean; enrolled: boolean }[]> = {};
  for (const nom of body.names as string[]) {
    const key = normalitzaNom(nom);
    const llista = hits.filter((h) => normalitzaNom(h.displayName) === key);
    if (llista.length > 0) {
      matches[nom] = llista.map((h) => ({ id: h.id, displayName: h.displayName, club: h.club, hasAccount: h.accountId !== null, enrolled: enrolled.has(h.id) }));
    }
  }
  return NextResponse.json({ matches });
}
