import { cookies } from 'next/headers';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { people } from '@/db/schema';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import ThemeToggle from '@/components/ThemeToggle';
import { getCurrentAccount } from '@/lib/authz';
import { DEVICE_COOKIE } from '@/lib/session';
import { loadDeviceOverview, loadPersonOverview, type PerfilResum } from '@/lib/profile-service';
import PerfilClient from './PerfilClient';

export const dynamic = 'force-dynamic';

const ESTAT: Record<string, string> = { registration: 'Inscripcions', active: 'En joc', finished: 'Acabat', draft: 'Esborrany' };

/**
 * Perfil i preferències. Amb compte: la fitxa i les estadístiques de tots els
 * campionats, les dades pròpies i el consentiment de contacte. Sense compte
 * (convidat): només lectura del que aquest dispositiu ha dit que és — la
 * identitat per dispositiu no demostra res i no permet editar dades.
 */
export default async function PreferenciesPage() {
  const cookieStore = await cookies();
  const theme = (cookieStore.get('theme')?.value ?? 'system') as 'light' | 'dark' | 'system';
  const account = await getCurrentAccount();
  const deviceId = cookieStore.get(DEVICE_COOKIE)?.value ?? null;

  let resum: PerfilResum | null = null;
  let nom: string | null = null;
  if (account) {
    resum = await loadPersonOverview(account.personId);
    const [p] = await db.select({ n: people.displayName }).from(people).where(eq(people.id, account.personId));
    nom = p?.n ?? account.displayName;
  } else if (deviceId) {
    resum = await loadDeviceOverview(deviceId);
  }

  return (
    <div className="max-w-md mx-auto space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold text-ink">{account ? nom : 'Perfil i preferències'}</h1>
        <p className="text-sm text-ink-3 mt-1">
          {account ? 'El teu perfil, les teves dades i les preferències.' : 'Convidat: veus el que aquest dispositiu ha triat. Per editar dades i veure tots els teus campionats cal un compte.'}
        </p>
      </div>

      {resum && resum.campionats.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display font-bold text-ink">{account ? 'Els meus campionats' : 'En aquest dispositiu'}</h2>
          {account && (
            <div className="grid grid-cols-2 gap-3">
              <Estad etiqueta="Campionats" valor={resum.totals.campionats} />
              <Estad etiqueta="Partides" valor={resum.totals.partides} />
              <Estad etiqueta="Victòries" valor={resum.totals.victories} color="text-win" />
              <Estad etiqueta="Derrotes" valor={resum.totals.derrotes} color="text-loss" />
            </div>
          )}
          <Card padding={false} className="divide-y divide-border">
            {resum.campionats.map((c) => (
              <Link key={c.entryId} href={`/campionat/${c.tournamentId}/jugadors/${c.entryId}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-2">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{c.name}</span>
                  <span className="block text-xs text-ink-3">
                    {c.visible
                      ? `${c.gamesPlayed} ${c.gamesPlayed === 1 ? 'partida' : 'partides'} · ${c.wins}V ${c.losses}D${c.draws ? ` ${c.draws}E` : ''}`
                      : 'Classificació encara no pública'}
                  </span>
                </span>
                <span className="flex items-center gap-2 flex-shrink-0">
                  {c.rank !== null && c.gamesPlayed > 0 && <Badge color="blue">#{c.rank}</Badge>}
                  <Badge color="gray">{ESTAT[c.status] ?? c.status}</Badge>
                </span>
              </Link>
            ))}
          </Card>
        </section>
      )}
      {resum && resum.campionats.length === 0 && (
        <Card><p className="text-sm text-ink-3">Encara no participes en cap campionat{account ? '' : ' des d’aquest dispositiu'}.</p></Card>
      )}

      {account ? (
        <PerfilClient rol={account.role} />
      ) : (
        <Card className="space-y-2">
          <p className="text-sm text-ink-2">Sense compte no pots editar dades personals ni gestionar el contacte.</p>
          <Link href="/login" className="text-sm font-semibold text-accent-ink hover:underline">Entra amb el teu compte</Link>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Aparença</CardTitle>
        </CardHeader>
        <p className="text-sm text-ink-3 mb-3">Tria com es mostra Classificat en aquest dispositiu.</p>
        <ThemeToggle current={theme} />
      </Card>
    </div>
  );
}

function Estad({ etiqueta, valor, color = 'text-ink' }: { etiqueta: string; valor: number; color?: string }) {
  return (
    <div className="bg-surface border border-border rounded-xl p-3 text-center">
      <p className="text-[11px] font-semibold text-ink-3 uppercase tracking-wide mb-1">{etiqueta}</p>
      <p className={`font-display text-xl font-bold tabular-nums ${color}`}>{valor}</p>
    </div>
  );
}
