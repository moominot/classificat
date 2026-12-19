import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { undoMerge } from '@/lib/people-merge';

type Params = { params: Promise<{ id: string }> };

/** POST — Desfà una fusió: torna a crear l'origen i li retorna el que se li havia pres. */
export async function POST(_req: Request, { params }: Params) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const { id } = await params;
  const r = await undoMerge(id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
