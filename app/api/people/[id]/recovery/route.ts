import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { creaEnllacRecuperacio, potRecuperar } from '@/lib/password-recovery';

type Params = { params: Promise<{ id: string }> };

/**
 * POST — Genera un enllaç de recuperació de contrasenya (d'un sol ús, 2 hores)
 * per a la persona. L'organització el fa arribar pel contacte de la persona.
 *
 * Superadmin, o un admin que gestioni una competició on la persona participa
 * (els comptes d'administrador només els recupera el superadmin). L'enllaç
 * només es torna ara: a la base de dades només en queda el hash.
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const { id } = await params;
  const p = await potRecuperar(guard.account, id);
  if (!p.ok) return NextResponse.json({ error: p.error }, { status: p.status });

  const { token, expiresAt } = await creaEnllacRecuperacio(p.accountId, guard.account.id);
  return NextResponse.json({ ok: true, url: `/recuperacio/${token}`, expiresAt: expiresAt.toISOString() }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
