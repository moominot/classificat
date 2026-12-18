'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { readError } from '@/lib/http';

type Estat = 'present' | 'absent' | 'pending';

/**
 * Per a qui gestiona: passar llista de la ronda que espera sorteig. Cada
 * jugador té «Hi és» / «No hi és»; tornar a tocar el botó actiu el deixa
 * pendent. El que marca l'admin mana sobre el que diguin els jugadors.
 *
 * Es renova sol amb l'AutoRefresh del campionat (uns 5 s): es veu en directe
 * com els jugadors marquen i desmarquen des del mòbil.
 */
export default function ConfirmacionsRonda({
  tournamentId,
  roundNumber,
  roundHref,
  jugadors,
}: {
  tournamentId: string;
  roundNumber: number;
  roundHref: string;
  jugadors: { id: string; name: string; status: Estat }[];
}) {
  const router = useRouter();
  // Marca local fins que el refresc porta la resposta del servidor.
  const [local, setLocal] = useState<Record<string, Estat>>({});
  const [error, setError] = useState('');

  // Quan el servidor ja reflecteix la marca, l'optimista sobra.
  useEffect(() => {
    setLocal((prev) => {
      const next = { ...prev };
      for (const j of jugadors) if (next[j.id] === j.status) delete next[j.id];
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [jugadors]);

  const estatDe = (j: { id: string; status: Estat }): Estat => local[j.id] ?? j.status;

  async function marca(id: string, actual: Estat, nou: 'present' | 'absent') {
    const destí: Estat = actual === nou ? 'pending' : nou;
    setError('');
    setLocal((prev) => ({ ...prev, [id]: destí }));
    const res = await fetch(`/api/tournaments/${tournamentId}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roundNumber, entryId: id, status: destí }),
    });
    if (!res.ok) setError(await readError(res, 'No s’ha pogut desar'));
    if (!res.ok) setLocal((prev) => { const n = { ...prev }; delete n[id]; return n; });
    router.refresh();
  }

  const compte = (e: Estat) => jugadors.filter((j) => estatDe(j) === e).length;

  return (
    <div className="rounded-2xl border border-accent bg-accent-tint p-4 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display font-bold text-ink">Confirmacions de la ronda {roundNumber}</h3>
        <Link href={roundHref} className="text-xs text-accent-ink hover:underline">Fer el sorteig</Link>
      </div>
      <p className="text-xs text-ink-2">
        {compte('present')} hi són · {compte('absent')} no hi són · {compte('pending')} pendents
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {[...jugadors].sort((a, b) => a.name.localeCompare(b.name, 'ca')).map((j) => {
          const e = estatDe(j);
          return (
            <li
              key={j.id}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${
                e === 'present'
                  ? 'bg-win-tint border-win'
                  : e === 'absent'
                    ? 'bg-loss-tint border-loss'
                    : 'bg-surface border-border'
              }`}
            >
              <span className={`flex-1 min-w-0 break-words ${e === 'absent' ? 'line-through text-loss' : 'text-ink'}`}>
                {j.name}
              </span>
              <button
                type="button"
                aria-pressed={e === 'present'}
                onClick={() => marca(j.id, e, 'present')}
                className={`rounded-md px-2 py-0.5 text-xs font-semibold border ${
                  e === 'present' ? 'bg-win text-surface border-win' : 'bg-surface text-ink-3 border-border'
                }`}
              >
                Hi és
              </button>
              <button
                type="button"
                aria-pressed={e === 'absent'}
                onClick={() => marca(j.id, e, 'absent')}
                className={`rounded-md px-2 py-0.5 text-xs font-semibold border ${
                  e === 'absent' ? 'bg-loss text-surface border-loss' : 'bg-surface text-ink-3 border-border'
                }`}
              >
                No hi és
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="text-sm text-loss">{error}</p>}
    </div>
  );
}
