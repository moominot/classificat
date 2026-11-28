'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';

/**
 * Botó que actualitza (o cerca, si encara no en tenen) el BARRUF de tots els
 * jugadors del campionat, i en mostra el resum. Dins d'un contenidor `flex-wrap`
 * el missatge ocupa tota l'amplada.
 */
export default function ActualitzaBarruf({ tournamentId }: { tournamentId: string }) {
  const router = useRouter();
  const [carregant, setCarregant] = useState(false);
  const [resultat, setResultat] = useState<{ ok: boolean; text: string } | null>(null);

  async function actualitza() {
    setCarregant(true);
    setResultat(null);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/barruf-sync`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResultat({ ok: false, text: data.error ?? "No s'ha pogut actualitzar el BARRUF" });
      } else {
        const sense: string[] = data.senseCoincidencia ?? [];
        const ambigus: string[] = data.ambigus ?? [];
        const parts = [`${data.actualitzats} actualitzat${data.actualitzats !== 1 ? 's' : ''} de ${data.total}`];
        if (data.vinculats > 0) parts.push(`${data.vinculats} vinculat${data.vinculats !== 1 ? 's' : ''} al registre`);
        if (sense.length > 0) parts.push(`sense coincidència: ${sense.join(', ')}`);
        if (ambigus.length > 0) parts.push(`nom ambigu: ${ambigus.join(', ')}`);
        setResultat({ ok: true, text: parts.join(' · ') });
        router.refresh();
      }
    } catch {
      setResultat({ ok: false, text: "No s'ha pogut contactar amb el servidor" });
    } finally {
      setCarregant(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={actualitza} loading={carregant}>
        Actualitza BARRUF
      </Button>
      {resultat && (
        <p className={`basis-full text-xs rounded-lg px-3 py-2 border ${resultat.ok ? 'bg-surface-2 border-border text-ink-2' : 'bg-loss-tint border-loss text-loss'}`}>
          {resultat.text}
        </p>
      )}
    </>
  );
}
