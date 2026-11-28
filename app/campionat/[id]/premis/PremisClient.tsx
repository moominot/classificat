'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Badge from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { GENERAL_KEY, MAX_PLACES, type PrizeResult } from '@/lib/prizes';
import { readError } from '@/lib/http';

export interface PremiConfig {
  key: string;
  label: string;
  tipus: 'general' | 'pregunta' | 'etiqueta';
  enabled: boolean;
  accumulable: boolean;
  places: number;
}

const ORDINALS = ['1r', '2n', '3r', '4t'];
const ordinal = (n: number) => ORDINALS[n - 1] ?? `${n}è`;

export default function PremisClient({
  tournamentId,
  canManage,
  items: initial,
  resultats,
  provisional,
  hiHaClassificacio,
}: {
  tournamentId: string;
  canManage: boolean;
  items: PremiConfig[];
  resultats: PrizeResult[];
  provisional: boolean;
  hiHaClassificacio: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [error, setError] = useState('');
  const [desant, setDesant] = useState(false);

  async function desa(next: PremiConfig[]) {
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
    else setError(await readError(res, 'No s\'han pogut desar els premis'));
  }

  function canvia(key: string, patch: Partial<PremiConfig>) {
    desa(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }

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
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="font-display font-bold text-lg text-ink">Premiats</h2>
        {provisional && hiHaClassificacio && (
          <p className="text-xs text-ink-3 bg-surface-2 border border-border rounded-lg px-3 py-2">
            Resultat provisional: el campionat encara no ha acabat (hi ha rondes sense tancar).
          </p>
        )}
        {!hiHaClassificacio ? (
          <p className="text-sm text-ink-3 text-center py-8">Encara no hi ha cap partida jugada.</p>
        ) : (
          resultats.map((r) => (
            <Card key={r.key}>
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <h3 className="font-semibold text-ink">{r.label}</h3>
                {r.key !== GENERAL_KEY && !r.accumulable && <Badge color="gray">No acumulable</Badge>}
              </div>
              {r.winners.length === 0 ? (
                <p className="text-sm text-ink-3">Encara no hi ha ningú.</p>
              ) : (
                <ol className="space-y-1.5">
                  {r.winners.map((w) => (
                    <li key={w.entryId} className="flex items-baseline gap-3">
                      <span className="w-8 font-display font-black text-accent-ink tabular-nums">{ordinal(w.place)}</span>
                      <span className="flex-1 min-w-0 font-semibold text-ink truncate">{w.name}</span>
                      {w.detail && <span className="text-sm text-ink-3 tabular-nums">{w.detail}</span>}
                    </li>
                  ))}
                </ol>
              )}
              {r.excluded.length > 0 && (
                <div className="mt-3 pt-2 border-t border-border space-y-0.5">
                  <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide">Exclosos</p>
                  {r.excluded.map((e) => (
                    <p key={e.entryId} className="text-xs text-ink-3">
                      {e.name}{e.detail ? ` (${e.detail})` : ''} — ja té {e.because.join(' i ')}
                    </p>
                  ))}
                </div>
              )}
            </Card>
          ))
        )}
      </section>

      {canManage && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display font-bold text-lg text-ink">Configura els premis</h2>
            <p className="text-xs text-ink-3 mt-1">
              De més a menys importància. Un premi no acumulable salta qui ja n&apos;ha guanyat un de major
              (i queda indicat com a exclòs). La classificació general és sempre el primer premi.
            </p>
          </div>
          {error && <p className="text-sm text-loss">{error}</p>}
          <Card padding={false}>
            <ul className="divide-y divide-border">
              {items.map((i, idx) => (
                <li key={i.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={desant || idx <= 1}
                      onClick={() => mou(i.key, -1)}
                      className="px-1.5 py-1 rounded text-accent-ink disabled:opacity-25"
                      aria-label="Puja"
                    >▲</button>
                    <button
                      type="button"
                      disabled={desant || idx === 0 || idx === items.length - 1}
                      onClick={() => mou(i.key, 1)}
                      className="px-1.5 py-1 rounded text-accent-ink disabled:opacity-25"
                      aria-label="Baixa"
                    >▼</button>
                  </div>
                  <span className="flex-1 min-w-40 text-sm font-medium text-ink">
                    {i.label}
                    {i.tipus === 'general' && <span className="ml-2 text-xs text-ink-3">1r, 2n i 3r · sempre</span>}
                  </span>
                  {i.tipus !== 'general' && (
                    <>
                      <label className="flex items-center gap-1.5 text-sm text-ink-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={i.enabled}
                          disabled={desant}
                          onChange={(e) => canvia(i.key, { enabled: e.target.checked })}
                          className="accent-accent"
                        />
                        Té premi
                      </label>
                      <label className={`flex items-center gap-1.5 text-sm cursor-pointer ${i.enabled ? 'text-ink-2' : 'text-ink-3 opacity-50'}`}>
                        <input
                          type="checkbox"
                          checked={i.accumulable}
                          disabled={desant || !i.enabled}
                          onChange={(e) => canvia(i.key, { accumulable: e.target.checked })}
                          className="accent-accent"
                        />
                        Acumulable
                      </label>
                      <label className={`flex items-center gap-1.5 text-sm ${i.enabled ? 'text-ink-2' : 'text-ink-3 opacity-50'}`}>
                        Premiats
                        <input
                          type="number"
                          min={1}
                          max={MAX_PLACES}
                          value={i.places}
                          disabled={desant || !i.enabled}
                          onChange={(e) => canvia(i.key, { places: Math.min(MAX_PLACES, Math.max(1, Number(e.target.value) || 1)) })}
                          className="w-16 text-sm border border-border rounded-lg px-2 py-1 bg-surface text-ink"
                        />
                      </label>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
