import { redirect } from 'next/navigation';
import { canManageTournament, getCurrentAccount } from '@/lib/authz';
import { loadPrizeItems } from '@/lib/prizes-store';
import ConfigPremis from './ConfigPremis';

export const dynamic = 'force-dynamic';

/** Configuració dels premis: només per a qui gestiona la competició (l'API ho torna a comprovar). */
export default async function ConfigPremisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const account = await getCurrentAccount();
  if (!account || !(await canManageTournament(account, id))) redirect(`/campionat/${id}`);

  const { items } = await loadPrizeItems(id);

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h2 className="font-display font-bold text-ink">Premis</h2>
        <p className="text-sm text-ink-3">
          De més a menys importància. Un premi no acumulable salta qui ja n&apos;ha guanyat un de major (queda
          indicat com a exclòs). Els jugadors només veuen la pestanya Premis quan el campionat és acabat
          (Ajustos → Estat); tu la veus sempre, amb premiats provisionals.
        </p>
      </div>
      <div className="bg-surface rounded-2xl border border-border p-4">
        <ConfigPremis tournamentId={id} items={items} />
      </div>
    </div>
  );
}
