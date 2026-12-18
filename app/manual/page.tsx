import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentAccount } from '@/lib/authz';
import { MANUAL } from './contingut';
import { MANUAL_JUGADOR } from './contingut-jugador';
import Manual from './Manual';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Manual — Classificat' };

const pastilla = (activa: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
    activa ? 'bg-accent text-surface' : 'bg-surface-2 text-ink-2 hover:text-ink'
  }`;

/**
 * Manuals per a admin i superadmin, en dues pestanyes: el d'administrador i el
 * dels jugadors (el mateix que veuen ells a /manual-jugador, que és públic).
 * La pestanya es tria amb `?manual=jugadors` perquè es pugui enllaçar.
 */
export default async function ManualPage({
  searchParams,
}: {
  searchParams: Promise<{ manual?: string }>;
}) {
  const account = await getCurrentAccount();
  if (!account) redirect('/login');
  if (account.role !== 'admin' && account.role !== 'superadmin') redirect('/');

  const jugadors = (await searchParams).manual === 'jugadors';

  return (
    <div className="space-y-6">
      <nav className="flex gap-1.5" aria-label="Manuals">
        <Link href="/manual" className={pastilla(!jugadors)} aria-current={!jugadors ? 'page' : undefined}>
          Administrador
        </Link>
        <Link href="/manual?manual=jugadors" className={pastilla(jugadors)} aria-current={jugadors ? 'page' : undefined}>
          Jugadors
        </Link>
      </nav>

      {jugadors ? (
        <Manual
          titol="Manual per a jugadors"
          subtitol="El que veuen i fan els jugadors, perquè sàpigues què els has d’explicar. És públic: els pots passar l’adreça /manual-jugador."
          seccions={MANUAL_JUGADOR}
        />
      ) : (
        <Manual
          titol="Manual d’administrador"
          subtitol="Guia pas a pas amb captures i animacions."
          seccions={MANUAL}
        />
      )}
    </div>
  );
}
