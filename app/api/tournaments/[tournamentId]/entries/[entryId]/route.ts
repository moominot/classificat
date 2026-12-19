import { normalizePhone } from '@/lib/phone';
import { NextResponse } from 'next/server';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { db } from '@/db';
import { entries, entryTags, groups, matchParticipants, people, tags, teams } from '@/db/schema';
import { requireTournamentAccess } from '@/lib/authz';
import { assignTeam } from '@/lib/team-assignment';

type Params = { params: Promise<{ tournamentId: string; entryId: string }> };

async function findEntry(tournamentId: string, entryId: string) {
  const [row] = await db
    .select()
    .from(entries)
    .where(and(eq(entries.id, entryId), eq(entries.tournamentId, tournamentId)));
  return row ?? null;
}

export async function GET(_req: Request, { params }: Params) {
  const { tournamentId, entryId } = await params;

  const [row] = await db
    .select({
      id: entries.id,
      tournamentId: entries.tournamentId,
      personId: entries.personId,
      displayName: people.displayName,
      alias: people.alias,
      club: people.club,
      photoUrl: people.photoUrl,
      barrufNumero: people.barrufNumero,
      rating: entries.rating,
      groupId: entries.groupId,
      teamId: entries.teamId,
      isActive: entries.isActive,
    })
    .from(entries)
    .innerJoin(people, eq(people.id, entries.personId))
    .where(and(eq(entries.id, entryId), eq(entries.tournamentId, tournamentId)));

  if (!row) return NextResponse.json({ error: 'Inscripció no trobada' }, { status: 404 });
  return NextResponse.json(row);
}

/**
 * PATCH — Canvia la inscripció i, si cal, les dades de la persona.
 *
 * El nom, el club i el contacte viuen a `people` i es comparteixen entre
 * competicions; el grup, l'equip i la valoració són d'aquesta competició.
 */
export async function PATCH(req: Request, { params }: Params) {
  const { tournamentId, entryId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const entry = await findEntry(tournamentId, entryId);
  if (!entry) return NextResponse.json({ error: 'Inscripció no trobada' }, { status: 404 });

  const body = await req.json().catch(() => ({}));

  if (body.groupId) {
    const [group] = await db
      .select()
      .from(groups)
      .where(and(eq(groups.id, body.groupId), eq(groups.tournamentId, tournamentId)));
    if (!group) return NextResponse.json({ error: 'Grup no trobat' }, { status: 404 });
  }
  if (body.teamId) {
    const [team] = await db
      .select()
      .from(teams)
      .where(and(eq(teams.id, body.teamId), eq(teams.tournamentId, tournamentId)));
    if (!team) return NextResponse.json({ error: 'Equip no trobat' }, { status: 404 });
  }
  if (body.tagIds !== undefined) {
    if (!Array.isArray(body.tagIds)) {
      return NextResponse.json({ error: 'tagIds ha de ser una llista' }, { status: 400 });
    }
    if (body.tagIds.length > 0) {
      const trobades = await db
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.tournamentId, tournamentId), inArray(tags.id, body.tagIds)));
      if (trobades.length !== new Set(body.tagIds).size) {
        return NextResponse.json({ error: 'Alguna etiqueta no existeix en aquesta competició' }, { status: 404 });
      }
    }
  }

  let phoneNet: string | null | undefined;
  if (body.phone !== undefined) {
    const r = normalizePhone(body.phone);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    phoneNet = r.value;
  }

  // Un número BARRUF identifica una sola persona: si ja és d'una altra, no es pot repetir (cal fusionar-les).
  if (body.barrufNumero !== undefined && body.barrufNumero !== null) {
    if (!Number.isInteger(body.barrufNumero) || body.barrufNumero < 1) {
      return NextResponse.json({ error: 'Número BARRUF no vàlid' }, { status: 400 });
    }
    const [altra] = await db
      .select({ name: people.displayName })
      .from(people)
      .where(and(eq(people.barrufNumero, body.barrufNumero), ne(people.id, entry.personId)));
    if (altra) {
      return NextResponse.json({ error: `Aquest número BARRUF ja és de «${altra.name}»: fusiona'ls al Registre de persones` }, { status: 409 });
    }
  }

  const entryUpdates: Partial<typeof entry> = {};
  if (body.rating !== undefined) entryUpdates.rating = body.rating;
  if (body.groupId !== undefined) entryUpdates.groupId = body.groupId;
  if (body.isActive !== undefined) entryUpdates.isActive = !!body.isActive;

  const personUpdates: Record<string, unknown> = {};
  if (body.displayName !== undefined) personUpdates.displayName = String(body.displayName).trim();
  if (body.club !== undefined) personUpdates.club = body.club;
  if (body.phone !== undefined) personUpdates.phone = phoneNet;
  if (body.email !== undefined) personUpdates.email = body.email;
  // Número del BARRUF (docs/api.md): identitat de la persona, no de la inscripció.
  if (body.barrufNumero !== undefined) personUpdates.barrufNumero = body.barrufNumero;

  if (Object.keys(entryUpdates).length > 0) {
    await db.update(entries).set(entryUpdates).where(eq(entries.id, entryId));
  }
  if (Object.keys(personUpdates).length > 0) {
    await db.update(people).set(personUpdates).where(eq(people.id, entry.personId));
  }
  if (body.teamId !== undefined) await assignTeam([entryId], body.teamId || null);
  // tagIds substitueix la llista sencera d'etiquetes d'aquest jugador.
  if (body.tagIds !== undefined) {
    await db.delete(entryTags).where(eq(entryTags.entryId, entryId));
    if (body.tagIds.length > 0) {
      await db.insert(entryTags).values(
        [...new Set(body.tagIds as string[])].map((tagId) => ({ entryId, tagId }))
      );
    }
  }

  // Les dades de contacte no s'ensenyen a la resposta (només es llegeixen amb l'API de contacte).
  const { phone: _phone, email: _email, ...personVisible } = personUpdates as Record<string, unknown>;
  void _phone; void _email;
  return NextResponse.json({ ...entry, ...entryUpdates, ...personVisible, ...(body.teamId !== undefined ? { teamId: body.teamId || null } : {}) });
}

/**
 * DELETE — Treu la inscripció.
 *
 * No s'esborra la persona: viu al registre i pot tenir historial en altres
 * competicions (§14.1). Si ja ha jugat, es desactiva en lloc d'esborrar-la,
 * perquè esborrar-la reescriuria resultats.
 */
export async function DELETE(_req: Request, { params }: Params) {
  const { tournamentId, entryId } = await params;
  const guard = await requireTournamentAccess(tournamentId);
  if (guard.error) return guard.error;

  const entry = await findEntry(tournamentId, entryId);
  if (!entry) return NextResponse.json({ error: 'Inscripció no trobada' }, { status: 404 });

  const [played] = await db
    .select({ id: matchParticipants.id })
    .from(matchParticipants)
    .where(eq(matchParticipants.entryId, entryId))
    .limit(1);

  if (played) {
    return NextResponse.json(
      { error: 'Aquest jugador ja té partides. Desactiva\'l en comptes d\'esborrar-lo.' },
      { status: 409 }
    );
  }

  await db.delete(entries).where(eq(entries.id, entryId));
  return new NextResponse(null, { status: 204 });
}
