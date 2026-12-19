import { redirect } from 'next/navigation';
import { getCurrentAccount } from '@/lib/authz';
import RegistreClient from './RegistreClient';

export const dynamic = 'force-dynamic';

/** Registre de persones: duplicats i fusions (admin i superadmin, docs/pla-rols.md §14.6). */
export default async function RegistrePage() {
  const account = await getCurrentAccount();
  if (!account) redirect('/login');
  if (account.role === 'user') redirect('/');
  return <RegistreClient />;
}
