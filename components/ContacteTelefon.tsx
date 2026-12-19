'use client';

import { useEffect, useState } from 'react';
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

/**
 * El meu contacte i el consentiment (només per a qui té compte). Per defecte
 * no es comparteix res: l'usuari ho activa i ho pot desfer quan vulgui.
 */
export function ConsentimentContacte() {
  const [estat, setEstat] = useState<{ phone: string | null; shareContact: boolean } | null>(null);
  const [telefon, setTelefon] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  useEffect(() => {
    let viu = true;
    fetch('/api/account/contact', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (viu && d) { setEstat(d); setTelefon(d.phone ?? ''); } })
      .catch(() => {});
    return () => { viu = false; };
  }, []);

  if (!estat) return null; // sense compte: res a configurar

  async function desa(cos: { shareContact?: boolean; phone?: string | null }) {
    setOcupat(true);
    setError('');
    setDesat(false);
    // Optimista: la casella respon a l'instant; si el servidor ho rebutja, es desfà.
    const abans = estat;
    if (cos.shareContact !== undefined) setEstat({ phone: abans!.phone, shareContact: cos.shareContact });
    const res = await fetch('/api/account/contact', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cos),
    });
    const d = await res.json().catch(() => null);
    if (res.ok) {
      const nou = await fetch('/api/account/contact', { cache: 'no-store' }).then((r) => r.json());
      setEstat(nou);
      setTelefon(nou.phone ?? '');
      setDesat(true);
    } else {
      setEstat(abans);
      setError(d?.error ?? 'Error en desar');
    }
    setOcupat(false);
  }

  const canviat = telefon.trim() !== (estat.phone ?? '');

  return (
    <section className="space-y-3">
      <h2 className="font-display font-bold text-ink">El meu contacte</h2>
      <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
        <p className="text-sm text-ink-3">
          Per defecte no es comparteix res. L’organització del campionat el pot veure; la resta de jugadors, només si ho autoritzes.
        </p>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-ink-2">El meu telèfon</span>
          <input
            type="tel"
            value={telefon}
            onChange={(e) => { setTelefon(e.target.value); setDesat(false); }}
            placeholder="ex. +34 612 345 678"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        {canviat && (
          <Button size="sm" loading={ocupat} onClick={() => desa({ phone: telefon.trim() || null })}>Desa el telèfon</Button>
        )}
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
            checked={estat.shareContact}
            disabled={ocupat || canviat}
            onChange={(e) => desa({ shareContact: e.target.checked })}
          />
          <span className="text-sm text-ink">
            Autoritzo que els altres jugadors d’aquest campionat amb compte em puguin escriure per WhatsApp.
          </span>
        </label>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        {desat && <p className="text-sm text-win">Desat.</p>}
      </div>
    </section>
  );
}
