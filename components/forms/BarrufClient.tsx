'use client';

import { useEffect, useState } from 'react';
import ActualitzaBarruf from './ActualitzaBarruf';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCanManage } from '@/components/ViewerContext';
import { readError } from '@/lib/http';

interface Estat {
  enviat: boolean;
  versio?: number;
  estat?: 'pendent' | 'importada' | 'descartada';
  barruf?: number | null;
  enllac?: string;
}

const ETIQUETA_ESTAT: Record<string, string> = {
  pendent: 'Pendent de revisió',
  importada: 'Importada al BARRUF',
  descartada: 'Descartada pel gestor',
};

function avui(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function BarrufClient({ tournamentId }: { tournamentId: string }) {
  const canManage = useCanManage();
  const [estat, setEstat] = useState<Estat | null>(null);
  const [carregant, setCarregant] = useState(true);
  const [estatError, setEstatError] = useState('');

  const [data, setData] = useState(avui());
  const [organitzador, setOrganitzador] = useState('');
  const [clubOrganitzador, setClubOrganitzador] = useState('');
  const [enviant, setEnviant] = useState(false);
  const [resultat, setResultat] = useState<{ ok: boolean; missatge: string; errors?: string[] } | null>(null);

  useEffect(() => {
    if (!canManage) return;
    carregaEstat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage]);

  async function carregaEstat() {
    setCarregant(true);
    setEstatError('');
    const res = await fetch(`/api/tournaments/${tournamentId}/barruf/estat`);
    if (res.ok) {
      setEstat(await res.json());
    } else {
      setEstatError(await readError(res, 'Error en consultar l\'estat'));
    }
    setCarregant(false);
  }

  async function handleEnviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviant(true);
    setResultat(null);

    const res = await fetch(`/api/tournaments/${tournamentId}/barruf/enviar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, organitzador: organitzador.trim(), clubOrganitzador: clubOrganitzador.trim() }),
    });
    const body = await res.json().catch(() => ({}));

    if (res.ok) {
      let missatge = body.missatge ?? 'Rebut. Queda pendent que un gestor el revisi i l\'importi.';
      if (body.partidesOmeses > 0) {
        missatge += ` (${body.partidesOmeses} partida${body.partidesOmeses !== 1 ? 's' : ''} de més de 2 jugadors no s'ha${body.partidesOmeses !== 1 ? 'n' : ''} pogut enviar.)`;
      }
      setResultat({ ok: true, missatge });
      carregaEstat();
    } else {
      setResultat({
        ok: false,
        missatge: body.error ?? 'Error en enviar el campionat',
        errors: body.errors,
      });
    }
    setEnviant(false);
  }

  if (!canManage) {
    return <p className="text-sm text-ink-3">Només qui gestiona la competició pot veure aquesta secció.</p>;
  }

  return (
    <div className="space-y-4 max-w-xl">
      <div>
        <h1 className="font-display text-xl font-bold text-ink">BARRUF</h1>
        <p className="text-sm text-ink-3 mt-1">
          Envia els resultats d&apos;aquest campionat perquè un gestor del BARRUF els revisi i els importi.
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle>Nivell BARRUF dels jugadors</CardTitle></CardHeader>
        <p className="text-sm text-ink-3 mb-3">
          Actualitza el nivell i el club de tots els jugadors des del registre del BARRUF. Qui encara no hi està
          vinculat es cerca pel nom (només si hi ha una única coincidència).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ActualitzaBarruf tournamentId={tournamentId} />
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Estat actual</CardTitle></CardHeader>
        {carregant ? (
          <p className="text-sm text-ink-3">Consultant…</p>
        ) : estatError ? (
          <p className="text-sm text-loss">{estatError}</p>
        ) : estat?.enviat ? (
          <div className="space-y-1 text-sm">
            <p className="text-ink">
              <span className="font-medium">{ETIQUETA_ESTAT[estat.estat ?? ''] ?? estat.estat}</span>
              {estat.versio != null && <span className="text-ink-3"> · versió {estat.versio}</span>}
            </p>
            {estat.barruf != null && (
              <p className="text-ink-3">Edició {estat.barruf} del BARRUF.</p>
            )}
            {estat.enllac && (
              <a href={estat.enllac} target="_blank" rel="noreferrer" className="text-accent-ink hover:underline">
                Veure al BARRUF →
              </a>
            )}
          </div>
        ) : (
          <p className="text-sm text-ink-3">Encara no s&apos;ha enviat cap resultat d&apos;aquest campionat.</p>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Enviar resultats</CardTitle></CardHeader>
        <form onSubmit={handleEnviar} className="space-y-3">
          <Input
            label="Data del campionat"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Organitzador (opcional)"
              value={organitzador}
              onChange={(e) => setOrganitzador(e.target.value)}
              placeholder="ex. CS Manacor"
            />
            <Input
              label="Club organitzador (opcional)"
              value={clubOrganitzador}
              onChange={(e) => setClubOrganitzador(e.target.value)}
              placeholder="ex. Manacor"
            />
          </div>

          <Button type="submit" loading={enviant}>Enviar al BARRUF</Button>

          {resultat && (
            <div className={`text-sm rounded-lg px-3 py-2 ${resultat.ok ? 'bg-win-tint text-win' : 'bg-loss-tint text-loss'}`}>
              <p>{resultat.missatge}</p>
              {resultat.errors && resultat.errors.length > 0 && (
                <ul className="list-disc list-inside mt-1 space-y-0.5">
                  {resultat.errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              )}
            </div>
          )}
        </form>
      </Card>

      <Programacio
        tournamentId={tournamentId}
        extra={{ data, organitzador: organitzador.trim(), clubOrganitzador: clubOrganitzador.trim() }}
        onSent={carregaEstat}
      />
    </div>
  );
}

interface EstatProgramacio {
  enabled: boolean;
  intervalMinutes: number;
  paused: 'auth' | null;
  nextAttemptAt: number | null;
  finalSent: boolean;
  lastAt: number | null;
  lastHash: string | null;
  lastVersio: number | null;
  lastEstat: string | null;
  lastError: string | null;
  lastErrors: string[] | null;
  lastErrorAt: number | null;
}

const fmtData = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString('ca-ES', { dateStyle: 'short', timeStyle: 'medium' }) : '—';

/** Enviament automàtic al BARRUF: activació, periodicitat i resultat de l'últim enviament. */
function Programacio({
  tournamentId,
  extra,
  onSent,
}: {
  tournamentId: string;
  extra: { data: string; organitzador: string; clubOrganitzador: string };
  onSent: () => void;
}) {
  const [estat, setEstat] = useState<EstatProgramacio | null>(null);
  const [minuts, setMinuts] = useState('15');
  const [desant, setDesant] = useState(false);
  const [error, setError] = useState('');

  async function carrega() {
    const res = await fetch(`/api/tournaments/${tournamentId}/barruf/programacio`);
    if (res.ok) {
      const d: EstatProgramacio = await res.json();
      setEstat(d);
      setMinuts(String(d.intervalMinutes));
    }
  }

  useEffect(() => {
    carrega();
    const t = setInterval(carrega, 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  async function desa(patch: Record<string, unknown>) {
    setDesant(true);
    setError('');
    const res = await fetch(`/api/tournaments/${tournamentId}/barruf/programacio`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extra, intervalMinutes: Number(minuts) || 15, ...patch }),
    });
    if (res.ok) {
      setEstat(await res.json());
      onSent();
    } else {
      setError(await readError(res, 'No s\'ha pogut desar la programació'));
    }
    setDesant(false);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Enviament automàtic</CardTitle></CardHeader>
      <p className="text-sm text-ink-3 -mt-2 mb-4">
        Envia el campionat al BARRUF cada cert temps mentre no s&apos;hagi acabat, i un darrer cop en acabar-lo. Cada
        enviament és una versió nova que substitueix l&apos;anterior; no s&apos;envia si el contingut no ha canviat. Es
        fan servir la data i l&apos;organitzador del formulari d&apos;aquí dalt.
      </p>

      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
          <input
            type="checkbox"
            checked={estat?.enabled ?? false}
            disabled={desant || !estat}
            onChange={(e) => desa({ enabled: e.target.checked })}
            className="accent-accent"
          />
          Enviament automàtic activat
        </label>

        <div className="flex items-end gap-2">
          <div className="w-40">
            <Input
              label="Cada (minuts)"
              type="number"
              min={5}
              value={minuts}
              onChange={(e) => setMinuts(e.target.value)}
            />
          </div>
          <Button type="button" variant="secondary" loading={desant} onClick={() => desa({})}>Desa</Button>
        </div>
        <p className="text-xs text-ink-3">Mínim 5 minuts. El planificador comprova cada minut.</p>

        {estat?.paused === 'auth' && (
          <div className="rounded-lg bg-loss-tint border border-loss px-3 py-2 text-sm text-loss space-y-2">
            <p>La clau del BARRUF no és vàlida: l&apos;enviament automàtic s&apos;ha aturat.</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => desa({ resume: true })}>
              Reprèn
            </Button>
          </div>
        )}

        {estat && (estat.lastAt || estat.lastError) && (
          <div className="text-sm space-y-1 border-t border-border pt-3">
            {estat.lastAt && (
              <p className="text-ink-2">
                Últim enviament: <span className="font-medium text-ink">{fmtData(estat.lastAt)}</span>
                {estat.lastVersio != null && ` · versió ${estat.lastVersio}`}
                {estat.lastEstat && ` · ${ETIQUETA_ESTAT[estat.lastEstat] ?? estat.lastEstat}`}
                {estat.lastHash && <span className="text-ink-3"> · {estat.lastHash.slice(0, 8)}</span>}
              </p>
            )}
            {estat.enabled && !estat.paused && !estat.finalSent && (
              <p className="text-ink-3">Proper intent: {fmtData(estat.nextAttemptAt)}</p>
            )}
            {estat.finalSent && <p className="text-ink-3">Campionat acabat: s&apos;ha fet el darrer enviament.</p>}
            {estat.lastError && (
              <div className="rounded-lg bg-loss-tint text-loss px-3 py-2">
                <p>{estat.lastError} <span className="text-xs">({fmtData(estat.lastErrorAt)})</span></p>
                {estat.lastErrors && estat.lastErrors.length > 0 && (
                  <ul className="list-disc list-inside mt-1 space-y-0.5">
                    {estat.lastErrors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {error && <p className="text-sm text-loss">{error}</p>}
      </div>
    </Card>
  );
}
