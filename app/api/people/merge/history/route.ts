import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { mergeHistory } from '@/lib/people-merge';

/** GET — Les últimes fusions (qui, quan, què), per desfer-les si cal. */
export async function GET() {
  const guard = await requireRole('admin');
  if (guard.error) return guard.error;
  return NextResponse.json(await mergeHistory(), { headers: { 'Cache-Control': 'no-store' } });
}
