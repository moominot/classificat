'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { useViewer } from '@/components/ViewerContext';
import type { MatchInfo, MeetupView } from '@/lib/meetups';

const REFRESC_MS = 10_000;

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

/** Vista de la trobada per al jugador (mòbil primer): respondre, triar partida i escriure al rival. */
export default function TrobadesJugador({ tournamentId, view, pendents }: { tournamentId: string; view: MeetupView; pendents: MatchInfo[] }) {
  const router = useRouter();
  const { entryId, role } = useViewer();
  const base = `/api/tournaments/${tournamentId}/meetup`;
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [quan, setQuan] = useState('');

  useEffect(() => {
    setQuan(new Date(view.meetup.startsAt).toLocaleString('ca', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }));
  }, [view.meetup.startsAt]);

  // Veure en directe qui s'apunta (conserva l'estat dels components).
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, REFRESC_MS);
    return () => clearInterval(t);
  }, [router]);

  const meuServidor = entryId ? view.attendees.find((a) => a.entryId === entryId) ?? null : null;
  // Estat optimista: el que s'acaba de prémer es veu a l'instant; en arribar dades noves del servidor, mana el servidor.
  const [local, setLocal] = useState<{ status: 'confirmed' | 'declined'; matchId: string | null; rivalContacted: boolean } | null>(null);
  const clauServidor = `${meuServidor?.status}|${meuServidor?.matchId}|${meuServidor?.rivalContacted}`;
  useEffect(() => { setLocal(null); }, [clauServidor]);
  const meu = meuServidor && local ? { ...meuServidor, ...local } : meuServidor;
  const previstes = new Set(view.matches.map((m) => m.matchId));
  const lesMeves = [...pendents].sort(
    (a, b) => Number(previstes.has(b.matchId)) - Number(previstes.has(a.matchId)) || a.roundNumber - b.roundNumber || a.tableNumber - b.tableNumber
  );
  const estatDe = new Map(view.attendees.map((a) => [a.entryId, a.status]));
  const bloquejat = meu?.source === 'admin' && meu.status !== 'pending';
  const potEscriure = role === 'user' && entryId !== null;

  async function respon(status: 'confirmed' | 'declined', matchId: string | null = null, rivalContacted = false) {
    setOcupat(true);
    setError('');
    setLocal({ status, matchId, rivalContacted });
    const res = await fetch(`${base}/attendance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, matchId, rivalContacted }),
    });
    if (!res.ok) {
      setError((await res.json().catch(() => null))?.error ?? 'Error en desar');
      setLocal(null);
    }
    setOcupat(false);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <Card className="space-y-1">
        <h2 className="font-display text-lg font-bold text-ink">{view.meetup.title}</h2>
        <p className="text-ink">{quan || '\u00a0'}</p>
        {view.meetup.location && <p className="text-sm text-ink-2">{view.meetup.location}</p>}
        {view.meetup.description && <p className="text-sm text-ink-3 whitespace-pre-line">{view.meetup.description}</p>}
      </Card>

      {!entryId ? (
        <Card className="space-y-2">
          <p className="text-sm text-ink-2">Per dir si hi seràs, digues qui ets.</p>
          <Link href={`/campionat/${tournamentId}`} className="text-sm font-semibold text-accent-ink hover:underline">Ves a l’inici i tria el teu nom</Link>
        </Card>
      ) : (
        <section className="space-y-3">
          <h2 className="font-display font-bold text-ink">Hi seràs?</h2>
          <Card className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Button
                size="lg"
                variant={meu?.status === 'confirmed' ? 'primary' : 'secondary'}
                disabled={ocupat || bloquejat}
                onClick={() => respon('confirmed', meu?.matchId ?? null, meu?.rivalContacted ?? false)}
              >Hi seré</Button>
              <Button
                size="lg"
                variant={meu?.status === 'declined' ? 'primary' : 'secondary'}
                disabled={ocupat || bloquejat}
                onClick={() => respon('declined')}
              >No hi seré</Button>
            </div>
            {bloquejat && <p className="text-sm text-ink-3">L’organització ja ho ha marcat per tu: si cal canviar-ho, parla-hi.</p>}
            {error && <p role="alert" className="text-sm text-loss">{error}</p>}

          </Card>
        </section>
      )}

      {entryId && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display font-bold text-ink">Les teves partides pendents</h2>
            <p className="text-sm text-ink-3">
              La marcada és la prevista per a aquesta trobada
              {meu?.status === 'confirmed' ? ': tria quina jugaràs.' : '.'}
            </p>
          </div>
          {lesMeves.length === 0 && <Card><p className="text-sm text-ink-3">No tens cap partida pendent.</p></Card>}
          {lesMeves.map((m) => {
            const rivals = m.players.filter((p) => p.entryId !== entryId);
            const prevista = previstes.has(m.matchId);
            const triada = prevista && meu?.status === 'confirmed' && meu.matchId === m.matchId;
            const potTriar = prevista && meu?.status === 'confirmed';
            return (
              <Card key={m.matchId} className={`space-y-2 ${prevista ? 'ring-2 ring-accent' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-ink">
                    {rivals.length > 0 ? <>Contra <strong>{rivals.map((r) => r.name).join(', ')}</strong></> : 'Descans (bye)'}
                    <span className="text-ink-3"> · Ronda {m.roundNumber}</span>
                  </span>
                  {prevista && <Badge color="blue">Prevista a la trobada</Badge>}
                </div>
                {prevista && rivals.length > 0 && (
                  <p className="text-sm text-ink-3">
                    {rivals.map((r) => `${r.name}: ${ESTAT[estatDe.get(r.entryId) ?? 'pending'].text.toLowerCase()}`).join(' · ')}
                    {' · '}{JUGARA[view.matches.find((x) => x.matchId === m.matchId)?.willPlay ?? 'maybe'].text.toLowerCase()}
                  </p>
                )}
                {potTriar && (
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name="partida"
                      className="h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                      checked={triada}
                      disabled={ocupat || bloquejat}
                      onChange={() => respon('confirmed', m.matchId, false)}
                    />
                    <span className="text-sm text-ink">Jugaré aquesta partida</span>
                  </label>
                )}
                {triada && rivals.length > 0 && (
                  <label className="flex items-center gap-2 pl-7 text-sm text-ink-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--color-accent)]"
                      checked={meu!.rivalContacted}
                      disabled={ocupat || bloquejat}
                      onChange={(e) => respon('confirmed', m.matchId, e.target.checked)}
                    />
                    He avisat el rival
                  </label>
                )}
                {potEscriure && rivals.map((r) => <BotoWhatsApp key={r.entryId} tournamentId={tournamentId} entryId={r.entryId} nom={r.name} />)}
              </Card>
            );
          })}
        </section>
      )}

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
          {view.attendees.map((a) => (
            <div key={a.entryId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
              <span className={`text-sm ${a.entryId === entryId ? 'font-bold' : 'font-medium'} text-ink`}>{a.name}</span>
              <Badge color={ESTAT[a.status].color}>{ESTAT[a.status].text}</Badge>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}

/** El telèfon es demana en prémer: no viatja amb la resta de dades de la trobada. */
function BotoWhatsApp({ tournamentId, entryId, nom }: { tournamentId: string; entryId: string; nom: string }) {
  const [msg, setMsg] = useState('');
  const [ocupat, setOcupat] = useState(false);

  async function obre() {
    setOcupat(true);
    setMsg('');
    const res = await fetch(`/api/tournaments/${tournamentId}/entries/${entryId}/contact`, { cache: 'no-store' });
    const dades = await res.json().catch(() => null);
    setOcupat(false);
    if (!res.ok) return setMsg(dades?.error ?? 'No s’ha pogut obtenir el contacte');
    if (!dades.whatsapp) return setMsg(`${nom} no té telèfon.`);
    window.open(dades.whatsapp, '_blank', 'noopener');
  }

  return (
    <div>
      <Button size="sm" variant="secondary" loading={ocupat} onClick={obre}>Escriu a {nom} per WhatsApp</Button>
      {msg && <p role="alert" className="mt-1 text-xs text-ink-3">{msg}</p>}
    </div>
  );
}
