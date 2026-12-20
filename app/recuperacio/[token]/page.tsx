import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { infoToken } from '@/lib/password-recovery';
import RestableixContrasenya from './RestableixContrasenya';

export const dynamic = 'force-dynamic';

/** Pàgina pública: contrasenya nova amb un enllaç de recuperació d'un sol ús. */
export default async function RecuperacioTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await infoToken(token);
  const motiu = info.valid ? null
    : info.reason === 'used' ? 'Aquest enllaç ja s’ha fet servir.'
    : info.reason === 'expired' ? 'Aquest enllaç ha caducat.'
    : 'No hem trobat aquest enllaç.';

  return (
    <div className="max-w-md mx-auto space-y-5">
      <h1 className="font-display text-xl font-bold text-ink">Nova contrasenya</h1>
      {info.valid ? (
        <RestableixContrasenya token={token} nom={info.displayName} />
      ) : (
        <Card className="space-y-2">
          <p className="text-sm text-ink-2">{motiu}</p>
          <p className="text-sm text-ink-3">Demana a l’organització un enllaç nou.</p>
          <Link href="/login" className="text-sm font-semibold text-accent-ink hover:underline">Torna a l’inici de sessió</Link>
        </Card>
      )}
    </div>
  );
}
