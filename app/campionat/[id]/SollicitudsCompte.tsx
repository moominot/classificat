'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { readError } from '@/lib/http';
import { normalizePhone } from '@/lib/phone';

export interface SolicitudCompte {
  id: string;
  displayName: string;
  message: string | null;
  status: 'pending' | 'approved';
  createdAt: string;
}

/**
 * Sol·licituds de compte de convidats. Aprovar-ne una genera un **enllaç d'un
 * sol ús** (caduca en 7 dies) que l'organització envia a la persona pel
 * contacte que ha deixat; l'enllaç només es veu aquesta vegada. El contacte
 * està amagat fins que es demana.
 */
export default function SollicitudsCompte({ tournamentId, solicituds }: { tournamentId: string; solicituds: SolicitudCompte[] }) {
  const router = useRouter();
  const base = `/api/tournaments/${tournamentId}/account-requests`;
  const [contactes, setContactes] = useState<Record<string, string>>({});
  const [enllacos, setEnllacos] = useState<Record<string, string>>({});
  const [ocupat, setOcupat] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copiat, setCopiat] = useState<string | null>(null);

  if (solicituds.length === 0) return null;

  async function mostraContactes() {
    const r = await fetch(base, { cache: 'no-store' });
    if (!r.ok) return setError(await readError(r, 'No s’ha pogut obtenir el contacte'));
    const llista: { id: string; contact?: string }[] = await r.json();
    setContactes(Object.fromEntries(llista.filter((x) => x.contact).map((x) => [x.id, x.contact as string])));
  }

  async function revisa(id: string, action: 'approve' | 'regenerate' | 'reject') {
    setOcupat(id);
    setError('');
    const r = await fetch(`${base}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    if (!r.ok) setError(await readError(r, 'Error en desar'));
    else {
      const d = await r.json();
      if (d.url) setEnllacos((prev) => ({ ...prev, [id]: `${window.location.origin}${d.url}` }));
      if (action === 'reject') setEnllacos((prev) => { const n = { ...prev }; delete n[id]; return n; });
      router.refresh();
    }
    setOcupat(null);
  }

  async function copia(id: string, url: string) {
    try { await navigator.clipboard.writeText(url); setCopiat(id); setTimeout(() => setCopiat(null), 2000); } catch { /* sense portapapers */ }
  }

  function whatsapp(contacte: string | undefined, url: string): string | null {
    if (!contacte) return null;
    const t = normalizePhone(contacte);
    if (!t.ok || !t.value) return null;
    const text = `Hola! Aquest és el teu enllaç per crear el teu compte a Classificat (un sol ús, caduca en 7 dies): ${url}`;
    return `https://wa.me/${t.value.slice(1)}?text=${encodeURIComponent(text)}`;
  }

  return (
    <Card padding={false}>
      <div className="px-4 pt-3.5 pb-2 flex items-center gap-2">
        <div className="flex-1"><CardTitle>Sol·licituds de compte ({solicituds.length})</CardTitle></div>
        {Object.keys(contactes).length === 0 && (
          <Button size="sm" variant="secondary" onClick={mostraContactes}>Mostra els contactes</Button>
        )}
      </div>
      <p className="px-4 pb-2 text-xs text-ink-3">
        Verifica qui és pel contacte que ha deixat abans d’aprovar. L’enllaç és d’un sol ús i només es veu quan el generes.
      </p>
      <ul className="divide-y divide-border">
        {solicituds.map((s) => {
          const url = enllacos[s.id];
          const wa = url ? whatsapp(contactes[s.id], url) : null;
          return (
            <li key={s.id} className="px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-ink">{s.displayName}</span>
                <Badge color={s.status === 'approved' ? 'green' : 'gray'}>{s.status === 'approved' ? 'Enllaç generat' : 'Pendent'}</Badge>
              </div>
              <p className="text-xs text-ink-3">
                Contacte: {contactes[s.id] ?? '••••••••'}
                {s.message && <span className="block mt-0.5">«{s.message}»</span>}
              </p>
              {url && (
                <div className="rounded-xl bg-surface-2 p-3 space-y-2">
                  <p className="text-xs text-ink-3">Enllaç (només es mostra ara):</p>
                  <p className="text-xs text-ink break-all select-all">{url}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => copia(s.id, url)}>{copiat === s.id ? 'Copiat' : 'Copia'}</Button>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold text-ink-2 hover:bg-surface-2">Envia per WhatsApp</a>}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {s.status === 'pending' ? (
                  <Button size="sm" loading={ocupat === s.id} disabled={ocupat !== null} onClick={() => revisa(s.id, 'approve')}>Aprova i genera l’enllaç</Button>
                ) : (
                  <Button size="sm" variant="secondary" loading={ocupat === s.id} disabled={ocupat !== null} onClick={() => revisa(s.id, 'regenerate')}>Torna a generar l’enllaç</Button>
                )}
                <Button size="sm" variant="ghost" className="text-loss hover:bg-loss-tint" disabled={ocupat !== null} onClick={() => revisa(s.id, 'reject')}>Rebutja</Button>
              </div>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-loss px-4 pb-3">{error}</p>}
    </Card>
  );
}
