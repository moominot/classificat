'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';

/**
 * Les dades de contacte estan **amagades per defecte**: el telèfon no viatja
 * amb les pàgines ni es pinta en clar. Només es demana a l'API de contacte
 * quan algú ho prem, i l'API decideix si té permís.
 */

async function demanaContacte(tournamentId: string, entryId: string) {
  const res = await fetch(`/api/tournaments/${tournamentId}/entries/${entryId}/contact`, { cache: 'no-store' });
  const dades = await res.json().catch(() => null);
  return { ok: res.ok, dades };
}

/** Botó de WhatsApp: el número no és a l'HTML; s'obté en prémer i s'obre l'enllaç. */
export function BotoWhatsApp({ tournamentId, entryId, nom }: { tournamentId: string; entryId: string; nom: string }) {
  const [msg, setMsg] = useState('');
  const [ocupat, setOcupat] = useState(false);

  async function obre() {
    setOcupat(true);
    setMsg('');
    const { ok, dades } = await demanaContacte(tournamentId, entryId);
    setOcupat(false);
    if (!ok) return setMsg(dades?.error ?? 'No s’ha pogut obtenir el contacte');
    if (!dades.whatsapp) return setMsg(`${nom} no té telèfon.`);
    window.open(dades.whatsapp, '_blank', 'noopener');
  }

  return (
    <div>
      <Button size="sm" variant="secondary" loading={ocupat} onClick={obre}>Escriu a {nom} per WhatsApp</Button>
      {msg && <p role="alert" className="mt-1 text-xs text-ink-3">{msg}</p>}
    </div>
  );
}

/** Telèfon emmascarat amb «Mostra»: només per a qui gestiona el campionat. */
export function TelefonAmagat({ tournamentId, entryId }: { tournamentId: string; entryId: string }) {
  const [telefon, setTelefon] = useState<string | null>(null);
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');

  async function mostra() {
    setOcupat(true);
    setError('');
    const { ok, dades } = await demanaContacte(tournamentId, entryId);
    setOcupat(false);
    if (!ok) return setError(dades?.error ?? 'No s’ha pogut obtenir');
    setTelefon(dades.phone ?? '');
  }

  if (telefon !== null) {
    return (
      <span>
        {telefon || 'Sense telèfon vàlid'}
        {' '}
        <button type="button" onClick={() => setTelefon(null)} className="text-accent-ink hover:underline cursor-pointer">Amaga</button>
      </span>
    );
  }
  return (
    <span>
      Telèfon: ••••••••{' '}
      <button type="button" disabled={ocupat} onClick={mostra} className="text-accent-ink hover:underline cursor-pointer">Mostra</button>
      {error && <span className="ml-2 text-loss">{error}</span>}
    </span>
  );
}
