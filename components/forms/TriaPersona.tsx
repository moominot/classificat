'use client';

import { useEffect, useState } from 'react';
import Badge from '@/components/ui/Badge';
import NomBarrufInput, { type BarrufResultat } from './NomBarrufInput';

export interface PersonaTriada {
  /** Persona ja existent al registre (cap duplicat). */
  personId: string | null;
  /** Jugador del BARRUF triat (la persona vinculada es reutilitza al servidor). */
  barrufNumero: number | null;
  displayName: string;
}

interface PersonaRegistre {
  id: string;
  displayName: string;
  club: string | null;
  barrufNumero: number | null;
  hasAccount: boolean;
}

export const BUIDA: PersonaTriada = { personId: null, barrufNumero: null, displayName: '' };

/**
 * Tria a qui pertany una cosa (un compte, una invitació…): una persona que ja
 * és al registre, un jugador del BARRUF o, només si no n'hi ha cap, una persona
 * nova. Així no es creen duplicats ni es perd l'historial ni el vincle BARRUF.
 */
export default function TriaPersona({
  value,
  onChange,
  label = 'Persona',
}: {
  value: PersonaTriada;
  onChange: (v: PersonaTriada) => void;
  label?: string;
}) {
  const [resultats, setResultats] = useState<PersonaRegistre[]>([]);
  const [vinculat, setVinculat] = useState<BarrufResultat['vinculat']>(null);
  const triada = value.personId !== null;

  useEffect(() => {
    const q = value.displayName.trim();
    if (triada || value.barrufNumero !== null || q.length < 2) { setResultats([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/people?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (res.ok) setResultats(await res.json());
      } catch { /* cancel·lada */ }
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value.displayName, value.barrufNumero, triada]);

  if (triada) {
    return (
      <div className="flex items-center gap-2 bg-accent-tint text-accent-ink text-sm font-medium px-3 py-2 rounded-lg">
        <span>{label}: <strong>{value.displayName}</strong> (del registre)</span>
        <button type="button" onClick={() => onChange(BUIDA)} className="ml-auto hover:opacity-70 cursor-pointer" aria-label="Treu la persona triada">✕</button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <NomBarrufInput
        label={label}
        value={value.displayName}
        onChange={(v) => { setVinculat(null); onChange({ personId: null, barrufNumero: null, displayName: v }); }}
        onPick={(b) => { setVinculat(b.vinculat ?? null); onChange({ personId: null, barrufNumero: b.numero, displayName: b.nom }); }}
        placeholder="Cerca pel nom: registre, usuaris o BARRUF"
      />
      {value.barrufNumero !== null && (
        <p className="text-xs text-ink-3">
          Jugador BARRUF #{value.barrufNumero}.{' '}
          {vinculat
            ? <>Ja és <strong>{vinculat.nom}</strong>{vinculat.teCompte ? ' (amb compte)' : ''}: s’hi vincularà, no se’n crearà una de nova.</>
            : 'Es crearà una persona nova vinculada a aquest número.'}
        </p>
      )}
      {resultats.length > 0 && (
        <ul className="rounded-xl border border-border divide-y divide-border bg-surface">
          {resultats.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                disabled={r.hasAccount}
                onClick={() => onChange({ personId: r.id, barrufNumero: null, displayName: r.displayName })}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-surface-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="text-ink">
                  {r.displayName}
                  {r.club && <span className="text-ink-3"> · {r.club}</span>}
                  {r.barrufNumero !== null && <span className="text-ink-3"> · BARRUF #{r.barrufNumero}</span>}
                </span>
                {r.hasAccount ? <Badge color="gray">Ja té compte</Badge> : <Badge color="blue">Del registre</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {resultats.length === 0 && value.personId === null && value.barrufNumero === null && value.displayName.trim().length >= 2 && (
        <p className="text-xs text-ink-3">Cap coincidència: es crearà una persona nova.</p>
      )}
    </div>
  );
}
