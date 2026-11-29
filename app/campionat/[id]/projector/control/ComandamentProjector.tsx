'use client';

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { canalProjector, type EstatProjector, type Ordre } from '../Projector';

/**
 * Comandament del projector, per a la pantalla principal del PC. Parla amb la
 * finestra del projector (oberta a l'altra pantalla) per un canal del mateix
 * navegador: cal que les dues pestanyes siguin al mateix navegador i perfil.
 */
/** Caixa amb vora a la pàgina pròpia; sense vora quan va dins el menú de la barra superior. */
function Caixa({ compacte, children }: { compacte: boolean; children: React.ReactNode }) {
  return compacte ? <div className="space-y-3">{children}</div> : <Card>{children}</Card>;
}

export default function ComandamentProjector({
  tournamentId,
  compacte = false,
}: {
  tournamentId: string;
  /** Dins el menú desplegable de la barra superior. */
  compacte?: boolean;
}) {
  const [estat, setEstat] = useState<EstatProjector | null>(null);
  const canal = useRef<BroadcastChannel | null>(null);
  const finestra = useRef<Window | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const c = new BroadcastChannel(canalProjector(tournamentId));
    canal.current = c;
    c.onmessage = (e: MessageEvent<EstatProjector | Ordre>) => {
      if ('pantalles' in e.data) setEstat(e.data);
    };
    c.postMessage({ tipus: 'hola' } satisfies Ordre);
    // Si el projector no respon, es considera tancat.
    const t = setInterval(() => c.postMessage({ tipus: 'hola' } satisfies Ordre), 3000);
    return () => { clearInterval(t); c.close(); canal.current = null; };
  }, [tournamentId]);

  function envia(o: Ordre) { canal.current?.postMessage(o); }

  function obreProjector() {
    // Una finestra pròpia, per arrossegar-la a l'altra pantalla i ampliar-la.
    finestra.current = window.open(`/campionat/${tournamentId}/projector`, 'projector', 'popup,width=1280,height=720');
  }

  return (
    <div className={compacte ? 'space-y-4' : 'max-w-2xl mx-auto space-y-4'}>
      <Caixa compacte={compacte}>
        <div className="space-y-3">
          <h1 className="font-display font-bold text-xl">Comandament del projector</h1>
          <p className="text-sm text-ink-3">
            Obre el projector, arrossega la finestra a la pantalla del projector i prem <kbd>f</kbd> allà
            (o doble clic al botó ⛶) per posar-la a pantalla completa. Des d&apos;aquí tries què es veu.
          </p>
          <Button onClick={obreProjector}>Obre el projector</Button>
        </div>
      </Caixa>

      {!estat ? (
        <p className="text-sm text-ink-3 text-center py-8">
          El projector no està obert (o és en un altre navegador). Obre&apos;l amb el botó d&apos;aquí dalt.
        </p>
      ) : (
        <Caixa compacte={compacte}>
          <div className="space-y-5">
            <div>
              <p className="text-xs uppercase tracking-wide text-ink-3 mb-2">Pantalla</p>
              <div className="flex flex-wrap gap-2">
                {estat.pantalles.map((p) => (
                  <Button
                    key={p.id}
                    variant={estat.pantalla === p.id ? 'primary' : 'secondary'}
                    onClick={() => envia({ tipus: 'pantalla', id: p.id })}
                  >
                    {p.titol}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs uppercase tracking-wide text-ink-3 mb-2">
                Pàgina {estat.pagina + 1} de {estat.totalPagines}
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1 py-4 text-lg" onClick={() => envia({ tipus: 'pagina', delta: -1 })}>← Anterior</Button>
                <Button variant="secondary" className="flex-1 py-4 text-lg" onClick={() => envia({ tipus: 'pagina', delta: 1 })}>Següent →</Button>
              </div>
            </div>

            <div>
              <p className="text-xs uppercase tracking-wide text-ink-3 mb-2">Avanç automàtic</p>
              <Button variant={estat.auto ? 'primary' : 'secondary'} onClick={() => envia({ tipus: 'auto', valor: !estat.auto })}>
                {estat.auto ? 'Activat: ho passa tot sol (pausa)' : 'Pausat: només canvia a mà (activa)'}
              </Button>
            </div>
          </div>
        </Caixa>
      )}
    </div>
  );
}
