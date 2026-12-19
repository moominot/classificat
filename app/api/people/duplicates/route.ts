import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { findDuplicateGroups } from '@/lib/people-merge';

/** GET — Possibles duplicats (mateix número BARRUF o mateix nom). Només suggereix; fusionar és decisió d'una persona. */
export async function GET() {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;
  return NextResponse.json(await findDuplicateGroups(), { headers: { 'Cache-Control': 'no-store' } });
}
