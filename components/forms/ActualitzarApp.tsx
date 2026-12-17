'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { readError } from '@/lib/http';

interface Dades {
  pendent: boolean;
  demanatFaSegons: number | null;
  actualitzador: { estat: 'en_curs' | 'fet' | 'error'; inici?: string; final?: string; pas?: string } | null;
  log: string;
}

/** Si el servidor no ha recollit la petició en aquest temps, l'actualitzador probablement no hi és instal·lat. */
const TEMPS_SENSE_RESPOSTA = 90;
const INTERVAL_MS = 3000;

const dataCurta = (iso?: string) => (iso ? new Date(iso).toLocaleString('ca') : '');

/**
 * Actualitza l'aplicació (git pull + docker compose up --build) des de la web.
 * Només el superadmin. L'aplicació no executa res: crea un fitxer senyal que
 * recull un actualitzador del servidor (docs/actualitzacio-servidor.md).
 */
export default function ActualitzarApp() {
  const [dades, setDades] = useState<Dades | null>(null);
  const [sensePols, setSensePols] = useState(false); // el servidor no respon: s'està reiniciant
  const [error, setError] = useState('');
  const [demanant, setDemanant] = useState(false);
  // Hem demanat l'actualització en aquesta pàgina: en acabar, recarreguem per carregar la versió nova.
  const esperant = useRef(false);

  const carrega = useCallback(async () => {
    try {
      const res = await fetch('/api/server/update', { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const d: Dades = await res.json();
      setDades(d);
      setSensePols(false);
      if (esperant.current && !d.pendent && d.actualitzador?.estat === 'fet') {
        esperant.current = false;
        window.location.reload();
      }
    } catch {
      // Mentre es reconstrueix el contenidor, l'aplicació no respon: és normal.
      setSensePols(true);
    }
  }, []);

  useEffect(() => {
    carrega();
  }, [carrega]);

  const treballant = Boolean(dades?.pendent || dades?.actualitzador?.estat === 'en_curs' || sensePols);
  useEffect(() => {
    if (!treballant) return;
    const id = setInterval(carrega, INTERVAL_MS);
    return () => clearInterval(id);
  }, [treballant, carrega]);

  async function actualitza() {
    if (!window.confirm("S'actualitzarà l'aplicació a l'última versió i es reiniciarà (uns minuts). Se'n fa una còpia de la base de dades abans. Vols continuar?")) return;
    setDemanant(true);
    setError('');
    const res = await fetch('/api/server/update', { method: 'POST' });
    if (!res.ok) setError(await readError(res, 'No s’ha pogut demanar l’actualització'));
    else esperant.current = true;
    setDemanant(false);
    await carrega();
  }

  async function cancela() {
    await fetch('/api/server/update', { method: 'DELETE' });
    esperant.current = false;
    await carrega();
  }

  const act = dades?.actualitzador;
  const sensePresa = (dades?.demanatFaSegons ?? 0) > TEMPS_SENSE_RESPOSTA;

  return (
    <Card>
      <CardHeader><CardTitle>Actualitzar l&apos;aplicació</CardTitle></CardHeader>
      <p className="text-sm text-ink-3 -mt-2 mb-4">
        Baixa l&apos;última versió i reinicia l&apos;aplicació al servidor. Abans, es fa una còpia de la base de dades.
        Durant uns minuts l&apos;aplicació pot deixar de respondre.
      </p>

      <div className="flex items-center gap-2 flex-wrap">
        <Button type="button" onClick={actualitza} loading={demanant} disabled={treballant}>
          Actualitza ara
        </Button>
        {dades?.pendent && (
          <Button type="button" variant="ghost" onClick={cancela}>Cancel·la la petició</Button>
        )}
      </div>

      {error && <p className="text-sm text-loss mt-3">{error}</p>}

      {dades?.pendent && !sensePresa && (
        <p className="text-sm text-ink-2 mt-3">Petició enviada. Esperant que el servidor la reculli…</p>
      )}
      {dades?.pendent && sensePresa && (
        <p className="text-sm text-loss mt-3">
          El servidor no ha recollit la petició. Comprova que l&apos;actualitzador estigui instal·lat
          (<code>docs/actualitzacio-servidor.md</code>).
        </p>
      )}
      {act?.estat === 'en_curs' && !dades?.pendent && (
        <p className="text-sm text-ink-2 mt-3">Actualitzant… pas: {act.pas}. La pàgina es recarregarà quan acabi.</p>
      )}
      {sensePols && (
        <p className="text-sm text-ink-2 mt-3">Reiniciant l&apos;aplicació… espera uns instants.</p>
      )}
      {act?.estat === 'fet' && !treballant && (
        <p className="text-sm text-win mt-3">Última actualització correcta: {dataCurta(act.final)}.</p>
      )}
      {act?.estat === 'error' && !treballant && (
        <p className="text-sm text-loss mt-3">
          L&apos;última actualització ha fallat ({dataCurta(act.final)}), pas: {act.pas}. La versió anterior continua en marxa.
        </p>
      )}

      {dades?.log && act?.estat !== 'fet' && (
        <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-surface-2 p-3 text-xs text-ink-2 whitespace-pre-wrap">
          {dades.log}
        </pre>
      )}
    </Card>
  );
}
