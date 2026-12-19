import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { mergePeople, previewMerge } from '@/lib/people-merge';

/**
 * Fusió de persones duplicades (docs/pla-rols.md §14.6): admin i superadmin.
 *
 * GET ?source=<id>&target=<id> — Previsualització: què s'arrossega i si hi ha conflictes.
 * POST { sourceId, targetId } — Fusiona: l'origen desapareix i tot passa al destí. Es pot desfer.
 */
export async function GET(req: Request) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const q = new URL(req.url).searchParams;
  const source = q.get('source');
  const target = q.get('target');
  if (!source || !target) return NextResponse.json({ error: 'Cal origen i destí' }, { status: 400 });

  const prev = await previewMerge(source, target);
  if ('error' in prev) return NextResponse.json({ error: prev.error }, { status: prev.status });
  return NextResponse.json(prev, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;

  const body = await req.json().catch(() => ({}));
  if (typeof body.sourceId !== 'string' || typeof body.targetId !== 'string') {
    return NextResponse.json({ error: 'Cal origen i destí' }, { status: 400 });
  }
  const r = await mergePeople(body.sourceId, body.targetId, guard.account.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, mergeId: r.mergeId }, { status: 201 });
}
