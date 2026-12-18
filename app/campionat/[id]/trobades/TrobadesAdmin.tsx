'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Badge from '@/components/ui/Badge';
import type { MatchInfo, MeetupView } from '@/lib/meetups';

type Props = {
  tournamentId: string;
  view: MeetupView | null;
  partides: MatchInfo[];
  previstes: string[];
};

/** `2026-12-23T19:00:00Z` → valor d'un `datetime-local` a l'hora del navegador. */
function aLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function crida(url: string, method: string, body?: unknown): Promise<string> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.ok) return '';
  return (await res.json().catch(() => null))?.error ?? 'Error en desar';
}

const ESTAT = {
  confirmed: { text: 'Hi serà', color: 'green' },
  declined: { text: 'No hi serà', color: 'red' },
  pending: { text: 'Sense resposta', color: 'gray' },
} as const;

const JUGARA = {
  yes: { text: 'Es jugarà', color: 'green' },
  maybe: { text: 'Per confirmar', color: 'yellow' },
  no: { text: 'No es jugarà', color: 'red' },
} as const;

export default function TrobadesAdmin({ tournamentId, view, partides, previstes }: Props) {
  const router = useRouter();
  const base = `/api/tournaments/${tournamentId}/meetup`;
  const meetup = view?.meetup ?? null;

  const [titol, setTitol] = useState(meetup?.title ?? 'Trobada');
  const [quan, setQuan] = useState('');
  const [lloc, setLloc] = useState(meetup?.location ?? '');
  const [descripcio, setDescripcio] = useState(meetup?.description ?? '');
  const [triades, setTriades] = useState<Set<string>>(new Set(previstes));
  const [error, setError] = useState('');
  const [ocupat, setOcupat] = useState(false);

  useEffect(() => { if (meetup) setQuan(aLocal(meetup.startsAt)); }, [meetup?.startsAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Les partides previstes poden canviar des del servidor (refresc automàtic); no trepitgem el que s'està triant.
  const clauPrevistes = previstes.join(',');
  useEffect(() => { setTriades(new Set(previstes)); }, [clauPrevistes]); // eslint-disable-line react-hooks/exhaustive-deps

  async function executa(fn: () => Promise<string>) {
    setOcupat(true);
    const err = await fn();
    setError(err);
    setOcupat(false);
    if (!err) router.refresh();
  }

  const desa = (estat: 'draft' | 'confirmed') =>
    executa(async () => {
      if (!quan) return 'Cal indicar el dia i l’hora';
      return crida(base, 'PUT', {
        title: titol,
        startsAt: new Date(quan).toISOString(),
        location: lloc,
        description: descripcio,
        status: estat,
      });
    });

  const desaPartides = () => executa(() => crida(`${base}/matches`, 'PUT', { matchIds: [...triades] }));
  const marca = (entryId: string, status: 'confirmed' | 'declined' | 'pending', matchId?: string | null) =>
    executa(() => crida(`${base}/attendance`, 'POST', { entryId, status, matchId: matchId ?? null }));
  const esborra = () => {
    if (!confirm('Esborrar la trobada i totes les respostes?')) return;
    return executa(async () => {
      const err = await crida(base, 'DELETE');
      if (!err) { setTriades(new Set()); setQuan(''); }
      return err;
    });
  };

  const rondes = [...new Set(partides.map((m) => m.roundNumber))].sort((a, b) => a - b);
  const canviades = [...triades].sort().join(',') !== [...previstes].sort().join(',');

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div>
          <h2 className="font-display font-bold text-ink">Propera trobada</h2>
          <p className="text-sm text-ink-3">
            Els jugadors només la veuen i hi responen quan està confirmada.
          </p>
        </div>
        <Card className="space-y-4">
          {meetup && (
            <div><Badge color={meetup.status === 'confirmed' ? 'green' : 'gray'}>{meetup.status === 'confirmed' ? 'Confirmada' : 'Esborrany'}</Badge></div>
          )}
          <Input label="Títol" value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={100} />
          <Input label="Dia i hora" type="datetime-local" value={quan} onChange={(e) => setQuan(e.target.value)} />
          <Input label="Lloc (opcional)" value={lloc} onChange={(e) => setLloc(e.target.value)} maxLength={200} />
          <Input label="Notes (opcional)" value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={1000} />
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {meetup?.status === 'confirmed' ? (
              <>
                <Button loading={ocupat} onClick={() => desa('confirmed')}>Desa</Button>
                <Button variant="secondary" disabled={ocupat} onClick={() => desa('draft')}>Torna a esborrany</Button>
              </>
            ) : (
              <>
                <Button variant="secondary" loading={ocupat} onClick={() => desa('draft')}>Desa l’esborrany</Button>
                <Button disabled={ocupat} onClick={() => desa('confirmed')}>Confirma i publica</Button>
              </>
            )}
            {meetup && <Button variant="danger" disabled={ocupat} onClick={esborra}>Esborra</Button>}
          </div>
        </Card>
      </section>

      {meetup && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display font-bold text-ink">Partides que tocaria jugar</h2>
            <p className="text-sm text-ink-3">Marca els aparellaments previstos per a aquesta trobada (només partides sense resultat).</p>
          </div>
          <Card className="space-y-4">
            {partides.length === 0 && <p className="text-sm text-ink-3">Encara no hi ha aparellaments.</p>}
            {rondes.map((r) => (
              <div key={r} className="space-y-1">
                <h3 className="text-sm font-semibold text-ink-2">Ronda {r}</h3>
                <ul className="space-y-1">
                  {partides.filter((m) => m.roundNumber === r).map((m) => {
                    const prevista = previstes.includes(m.matchId);
                    const bloquejada = m.played && !prevista;
                    return (
                      <li key={m.matchId}>
                        <label className={`flex items-start gap-3 py-1.5 ${bloquejada ? 'opacity-50' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                            disabled={bloquejada}
                            checked={triades.has(m.matchId)}
                            onChange={(e) => setTriades((prev) => {
                              const n = new Set(prev);
                              if (e.target.checked) n.add(m.matchId); else n.delete(m.matchId);
                              return n;
                            })}
                          />
                          <span className="text-sm text-ink">
                            <span className="text-ink-3">Taula {m.tableNumber} · </span>
                            {m.players.map((p) => p.name).join(' – ')}
                            {m.played && <span className="text-ink-3"> (jugada)</span>}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <Button loading={ocupat} disabled={!canviades} onClick={desaPartides}>Desa les partides</Button>
          </Card>
        </section>
      )}

      {view && (
        <>
          <section className="space-y-3">
            <h2 className="font-display font-bold text-ink">Partides que es jugaran</h2>
            <Card className="space-y-2">
              {view.matches.length === 0 && <p className="text-sm text-ink-3">Cap partida prevista.</p>}
              {[...view.matches].sort((a, b) => a.roundNumber - b.roundNumber || a.tableNumber - b.tableNumber).map((m) => (
                <div key={m.matchId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-sm text-ink">
                    <span className="text-ink-3">R{m.roundNumber} · </span>
                    {m.players.map((p) => p.name).join(' – ')}
                  </span>
                  <Badge color={JUGARA[m.willPlay].color}>{JUGARA[m.willPlay].text}</Badge>
                </div>
              ))}
            </Card>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="font-display font-bold text-ink">Qui hi serà</h2>
              <p className="text-sm text-ink-3">
                {view.attendees.filter((a) => a.status === 'confirmed').length} hi seran ·{' '}
                {view.attendees.filter((a) => a.status === 'declined').length} no ·{' '}
                {view.attendees.filter((a) => a.status === 'pending').length} sense resposta
              </p>
            </div>
            <Card padding={false} className="divide-y divide-border">
              {view.attendees.map((a) => {
                const partida = a.matchId ? view.matches.find((m) => m.matchId === a.matchId) : null;
                const rival = partida?.players.filter((p) => p.entryId !== a.entryId).map((p) => p.name).join(', ');
                return (
                  <div key={a.entryId} className="p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="font-medium text-ink">{a.name}</span>
                      <span className="flex items-center gap-2">
                        {a.source === 'admin' && a.status !== 'pending' && <span className="text-xs text-ink-3">marcat per l’organització</span>}
                        <Badge color={ESTAT[a.status].color}>{ESTAT[a.status].text}</Badge>
                      </span>
                    </div>
                    {a.status === 'confirmed' && (
                      <p className="text-sm text-ink-3">
                        {partida ? `Jugarà contra ${rival || '—'} (R${partida.roundNumber})${a.rivalContacted ? ' · rival avisat' : ''}` : 'Encara no ha triat partida'}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" disabled={ocupat || a.status === 'confirmed' && a.source === 'admin'} onClick={() => marca(a.entryId, 'confirmed', a.matchId)}>Hi és</Button>
                      <Button size="sm" variant="secondary" disabled={ocupat || a.status === 'declined' && a.source === 'admin'} onClick={() => marca(a.entryId, 'declined')}>No hi és</Button>
                      {a.status !== 'pending' && (
                        <Button size="sm" variant="ghost" disabled={ocupat} onClick={() => marca(a.entryId, 'pending')}>Treu la marca</Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
