import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import RecuperaAmbCodi from './RecuperaAmbCodi';

/** Pàgina pública: has oblidat la contrasenya. Sense correu, hi ha dues vies. */
export default function RecuperacioPage() {
  return (
    <div className="max-w-md mx-auto space-y-5">
      <h1 className="font-display text-xl font-bold text-ink">Has oblidat la contrasenya?</h1>
      <Card className="space-y-2">
        <h2 className="font-semibold text-ink">1. Amb un codi de recuperació</h2>
        <p className="text-sm text-ink-3">Si en vas desar, introdueix l’usuari i un dels codis (cada codi serveix una sola vegada).</p>
        <RecuperaAmbCodi />
      </Card>
      <Card className="space-y-2">
        <h2 className="font-semibold text-ink">2. Amb un enllaç de l’organització</h2>
        <p className="text-sm text-ink-3">
          Demana a l’organització del teu campionat que et generi un <strong>enllaç de recuperació</strong>. Te’l faran arribar pel teu contacte (per exemple, per WhatsApp) i caduca en 2 hores.
        </p>
      </Card>
      <p className="text-center text-sm"><Link href="/login" className="text-accent-ink hover:underline">Torna a l’inici de sessió</Link></p>
    </div>
  );
}
