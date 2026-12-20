'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';
import { readError } from '@/lib/http';

/**
 * Per a qui gestiona la competició: genera un enllaç de recuperació de
 * contrasenya (d'un sol ús, 2 hores) per a un jugador amb compte. L'enllaç només
 * es veu ara; el número per al WhatsApp es demana en prémer (dades amagades).
 */
export default function GeneraRecuperacio({ personId, tournamentId, entryId, nom }: { personId: string; tournamentId: string; entryId: string; nom: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [copiat, setCopiat] = useState(false);

  async function genera() {
    setOcupat(true);
    setError('');
    const r = await fetch(`/api/people/${personId}/recovery`, { method: 'POST' });
    if (r.ok) setUrl(`${window.location.origin}${(await r.json()).url}`);
    else setError(await readError(r, 'No s’ha pogut generar l’enllaç'));
    setOcupat(false);
  }

  async function whatsapp() {
    if (!url) return;
    const r = await fetch(`/api/tournaments/${tournamentId}/entries/${entryId}/contact`, { cache: 'no-store' });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.phone) return setError('No hi ha un telèfon vàlid: copia l’enllaç i envia’l pel canal que tinguis.');
    const text = `Hola! Aquest és l'enllaç per posar una contrasenya nova a Classificat (un sol ús, caduca en 2 hores): ${url}`;
    window.open(`https://wa.me/${String(d.phone).replace('+', '')}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  return (
    <Card className="space-y-2">
      <CardTitle>Compte de {nom}</CardTitle>
      <p className="text-sm text-ink-3">Si ha oblidat la contrasenya, genera-li un enllaç d’un sol ús per posar-ne una de nova. Verifica abans que és ell.</p>
      {url ? (
        <div className="rounded-xl bg-surface-2 p-3 space-y-2">
          <p className="text-xs text-ink-3">Enllaç (només es mostra ara; caduca en 2 hores):</p>
          <p className="text-xs text-ink break-all select-all">{url}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopiat(true); setTimeout(() => setCopiat(false), 2000); } catch { /* sense portapapers */ } }}>{copiat ? 'Copiat' : 'Copia'}</Button>
            <Button size="sm" variant="secondary" onClick={whatsapp}>Envia per WhatsApp</Button>
          </div>
        </div>
      ) : (
        <Button variant="secondary" loading={ocupat} onClick={genera}>Genera enllaç de recuperació</Button>
      )}
      {error && <p role="alert" className="text-sm text-loss">{error}</p>}
    </Card>
  );
}
