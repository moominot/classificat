import { NextResponse } from 'next/server';
import { canManageTournament, getCurrentAccount } from '@/lib/authz';
import { buildChampionshipXlsx } from '@/lib/export-xlsx';
import { writeXlsx } from '@/lib/xlsx';

type Params = { params: Promise<{ tournamentId: string }> };

/**
 * GET — Tot el campionat en un .xlsx (classificació, jugadors i partides).
 *
 * És **públic**: no cal sessió, però la visibilitat s'aplica igual que a la
 * web. Qui gestiona la competició ho baixa tot en temps real; la resta, el
 * que veuria a la classificació (docs/pla-rols.md §8.2, §8.3).
 */
export async function GET(_req: Request, { params }: Params) {
  const { tournamentId } = await params;

  const account = await getCurrentAccount();
  const canManage = account ? await canManageTournament(account, tournamentId) : false;

  const result = await buildChampionshipXlsx(tournamentId, { canManage });
  if (!result) return NextResponse.json({ error: 'Competició no trobada' }, { status: 404 });
  if (result.sheets.length === 0) {
    return NextResponse.json({ error: 'La classificació no és pública' }, { status: 403 });
  }

  const base =
    result.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'campionat';

  return new Response(Buffer.from(writeXlsx(result.sheets)), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${base}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
