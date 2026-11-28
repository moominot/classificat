'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { GENERAL_KEY, MAX_PLACES, type PrizeItem } from '@/lib/prizes';
import { readError } from '@/lib/http';

/**
 * Llista de premis possibles, de més a menys importància: la general fixa a
 * dalt, i per a la resta «Té premi», «Acumulable» i quants es premien. Es
 * desa a cada canvi.
 */
export default function ConfigPremis({ tournamentId, items: initial }: { tournamentId: string; items: PrizeItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [error, setError] = useState('');
  const [desant, setDesant] = useState(false);

  async function desa(next: PrizeItem[]) {
    setItems(next);
    setDesant(true);
    setError('');
    const rest = next.filter((i) => i.key !== GENERAL_KEY);
    const res = await fetch(`/api/tournaments/${tournamentId}/prizes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order: rest.map((i) => i.key),
        settings: Object.fromEntries(
          rest.map((i) => [i.key, { enabled: i.enabled, accumulable: i.accumulable, places: i.places }])
        ),
      }),
    });
    setDesant(false);
    if (res.ok) router.refresh();
    else setError(await readError(res, "No s'han pogut desar els premis"));
  }

  const canvia = (key: string, patch: Partial<PrizeItem>) =>
    desa(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  function mou(key: string, delta: -1 | 1) {
    const i = items.findIndex((x) => x.key === key);
    const j = i + delta;
    // La general és sempre la primera i no es mou.
    if (j < 1 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    desa(next);
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-loss">{error}</p>}
      <ul className="divide-y divide-border -mx-4">
        {items.map((i, idx) => (
          <li key={i.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex items-center gap-1">
              <button type="button" disabled={desant || idx <= 1} onClick={() => mou(i.key, -1)}
                className="px-1.5 py-1 rounded text-accent-ink disabled:opacity-25" aria-label="Puja">▲</button>
              <button type="button" disabled={desant || idx === 0 || idx === items.length - 1} onClick={() => mou(i.key, 1)}
                className="px-1.5 py-1 rounded text-accent-ink disabled:opacity-25" aria-label="Baixa">▼</button>
            </div>
            <span className="flex-1 min-w-40 text-sm font-medium text-ink">
              {i.label}
              {i.tipus === 'general' && <span className="ml-2 text-xs text-ink-3">1r, 2n i 3r · sempre</span>}
            </span>
            {i.tipus !== 'general' && (
              <>
                <label className="flex items-center gap-1.5 text-sm text-ink-2 cursor-pointer">
                  <input type="checkbox" checked={i.enabled} disabled={desant}
                    onChange={(e) => canvia(i.key, { enabled: e.target.checked })} className="accent-accent" />
                  Té premi
                </label>
                <label className={`flex items-center gap-1.5 text-sm cursor-pointer ${i.enabled ? 'text-ink-2' : 'text-ink-3 opacity-50'}`}>
                  <input type="checkbox" checked={i.accumulable} disabled={desant || !i.enabled}
                    onChange={(e) => canvia(i.key, { accumulable: e.target.checked })} className="accent-accent" />
                  Acumulable
                </label>
                <label className={`flex items-center gap-1.5 text-sm ${i.enabled ? 'text-ink-2' : 'text-ink-3 opacity-50'}`}>
                  Premiats
                  <input type="number" min={1} max={MAX_PLACES} value={i.places} disabled={desant || !i.enabled}
                    onChange={(e) => canvia(i.key, { places: Math.min(MAX_PLACES, Math.max(1, Number(e.target.value) || 1)) })}
                    className="w-16 text-sm border border-border rounded-lg px-2 py-1 bg-surface text-ink" />
                </label>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
