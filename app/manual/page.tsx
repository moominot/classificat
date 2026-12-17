import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentAccount } from '@/lib/authz';
import { MANUAL } from './contingut';
import Manual from './Manual';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Manual d’administrador — Classificat' };

/** Manual d'administrador: només per a admin i superadmin. */
export default async function ManualPage() {
  const account = await getCurrentAccount();
  if (!account) redirect('/login');
  if (account.role !== 'admin' && account.role !== 'superadmin') redirect('/');

  return (
    <Manual
      titol="Manual d’administrador"
      subtitol="Guia pas a pas amb captures i animacions."
      seccions={MANUAL}
    />
  );
}
