'use client';

import { useCallback, useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { readError } from '@/lib/http';

interface PersonaDup { id: string; displayName: string; club: string | null; barrufNumero: number | null; hasAccount: boolean; entries: number }
interface Grup { motiu: 'barruf' | 'nom'; clau: string; persones: PersonaDup[] }
interface Resum { id: string; displayName: string; club: string | null; barrufNumero: number | null; hasAccount: boolean; entries: { entryId: string; tournament: string; matches: number }[] }
interface Previsio { source: Resum; target: Resum; conflicts: string[]; inherits: string[] }
interface Fusio { id: string; source: string; target: string; entries: number; by: string; at: string; undone: boolean }

const CAMP: Record<string, string> = {
  alias: 'àlies', fullName: 'nom complet', photoUrl: 'foto', club: 'club', rating: 'valoració', barrufNumero: 'número BARRUF', phone: 'telèfon', email: 'correu',
};

export default function RegistreClient() {
  const [grups, setGrups] = useState<Grup[]>([]);
  const [historial, setHistorial] = useState<Fusio[]>([]);
  const [error, setError] = useState('');
  const [ocupat, setOcupat] = useState(false);
  // Fusió en preparació
  const [origen, setOrigen] = useState<{ id: string; displayName: string } | null>(null);
  const [desti, setDesti] = useState<{ id: string; displayName: string } | null>(null);
  const [previsio, setPrevisio] = useState<Previsio | null>(null);

  const carrega = useCallback(async () => {
    const [d, h] = await Promise.all([fetch('/api/people/duplicates'), fetch('/api/people/merge/history')]);
    if (d.ok) setGrups(await d.json());
    if (h.ok) setHistorial(await h.json());
  }, []);
  useEffect(() => { carrega(); }, [carrega]);

  useEffect(() => {
    setPrevisio(null);
    if (!origen || !desti) return;
    if (origen.id === desti.id) { setError('Cal triar dues persones diferents'); return; }
    setError('');
    fetch(`/api/people/merge?source=${origen.id}&target=${desti.id}`)
      .then(async (r) => (r.ok ? setPrevisio(await r.json()) : setError(await readError(r, 'Error en la previsualització'))));
  }, [origen, desti]);

  async function fusiona() {
    if (!origen || !desti) return;
    setOcupat(true);
    setError('');
    const r = await fetch('/api/people/merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceId: origen.id, targetId: desti.id }) });
    if (r.ok) { setOrigen(null); setDesti(null); await carrega(); } else setError(await readError(r, 'Error en fusionar'));
    setOcupat(false);
  }

  async function desfes(id: string) {
    setOcupat(true);
    setError('');
    const r = await fetch(`/api/people/merge/${id}/undo`, { method: 'POST' });
    if (r.ok) await carrega(); else setError(await readError(r, 'Error en desfer'));
    setOcupat(false);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-ink">Registre de persones</h1>
        <p className="text-sm text-ink-3 mt-1">Troba i fusiona duplicats. Mai és automàtic: tu decideixes, es veu què s’arrossega i es pot desfer.</p>
      </div>

      {error && <p role="alert" className="text-sm text-loss">{error}</p>}

      <section className="space-y-3">
        <h2 className="font-display font-bold text-ink">Fusió</h2>
        <Card className="space-y-3">
          <CercaPersona etiqueta="Persona a eliminar (duplicat)" triada={origen} onTria={setOrigen} />
          <CercaPersona etiqueta="Persona que es conserva" triada={desti} onTria={setDesti} />
          {previsio && <PrevisioFusio p={previsio} />}
          <Button disabled={!previsio || previsio.conflicts.length > 0} loading={ocupat} onClick={fusiona}>
            Fusiona
          </Button>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-bold text-ink">Possibles duplicats ({grups.length})</h2>
        {grups.length === 0 && <Card><p className="text-sm text-ink-3">No n’hi ha cap.</p></Card>}
        {grups.map((g) => (
          <Card key={`${g.motiu}-${g.clau}`} className="space-y-2">
            <p className="text-xs font-medium text-ink-3">{g.motiu === 'barruf' ? 'Mateix número BARRUF' : 'Mateix nom'}: {g.clau}</p>
            {g.persones.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="text-sm text-ink">
                  {p.displayName}
                  <span className="text-ink-3">{p.club ? ` · ${p.club}` : ''}{p.barrufNumero !== null ? ` · BARRUF #${p.barrufNumero}` : ''} · {p.entries} {p.entries === 1 ? 'competició' : 'competicions'}</span>
                  {p.hasAccount && <span className="ml-2"><Badge color="blue">Amb compte</Badge></span>}
                </span>
                <span className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setOrigen({ id: p.id, displayName: p.displayName })}>Elimina aquesta</Button>
                  <Button size="sm" variant="secondary" onClick={() => setDesti({ id: p.id, displayName: p.displayName })}>Conserva aquesta</Button>
                </span>
              </div>
            ))}
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-bold text-ink">Historial de fusions</h2>
        <Card padding={false} className="divide-y divide-border">
          {historial.length === 0 && <p className="p-4 text-sm text-ink-3">Cap fusió encara.</p>}
          {historial.map((f) => (
            <div key={f.id} className="p-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-sm text-ink">
                <strong>{f.source}</strong> → {f.target}
                <span className="block text-xs text-ink-3">{f.entries} {f.entries === 1 ? 'inscripció' : 'inscripcions'} · {f.by} · {new Date(f.at).toLocaleString('ca')}</span>
              </span>
              {f.undone ? <Badge color="gray">Desfeta</Badge> : <Button size="sm" variant="secondary" disabled={ocupat} onClick={() => desfes(f.id)}>Desfés</Button>}
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}

function PrevisioFusio({ p }: { p: Previsio }) {
  const llista = (r: Resum) => (
    <div className="text-sm">
      <p className="font-semibold text-ink">{r.displayName}{r.hasAccount && <span className="ml-2"><Badge color="blue">Amb compte</Badge></span>}</p>
      <p className="text-xs text-ink-3">{r.club ?? 'Sense club'}{r.barrufNumero !== null ? ` · BARRUF #${r.barrufNumero}` : ''}</p>
      {r.entries.length === 0 ? <p className="text-xs text-ink-3">Cap competició.</p> : (
        <ul className="text-xs text-ink-3 list-disc pl-4">
          {r.entries.map((e) => <li key={e.entryId}>{e.tournament} ({e.matches} {e.matches === 1 ? 'partida' : 'partides'})</li>)}
        </ul>
      )}
    </div>
  );
  return (
    <div className="rounded-xl bg-surface-2 p-3 space-y-3">
      <div className="grid sm:grid-cols-2 gap-3">
        <div><p className="text-xs font-medium text-ink-3 mb-1">S’elimina</p>{llista(p.source)}</div>
        <div><p className="text-xs font-medium text-ink-3 mb-1">Es conserva</p>{llista(p.target)}</div>
      </div>
      {p.inherits.length > 0 && <p className="text-xs text-ink-3">El que es conserva heretarà: {p.inherits.map((c) => CAMP[c] ?? c).join(', ')}.</p>}
      <p className="text-xs text-ink-3">Les inscripcions {p.source.hasAccount ? 'i el compte ' : ''}de qui s’elimina passaran a qui es conserva. Els resultats no es toquen.</p>
      {p.conflicts.map((c) => <p key={c} role="alert" className="text-sm text-loss">{c}</p>)}
    </div>
  );
}

function CercaPersona({ etiqueta, triada, onTria }: { etiqueta: string; triada: { id: string; displayName: string } | null; onTria: (p: { id: string; displayName: string } | null) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ id: string; displayName: string; club: string | null; barrufNumero: number | null }[]>([]);
  useEffect(() => {
    if (triada || q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/people?q=${encodeURIComponent(q.trim())}`);
      if (r.ok) setRes(await r.json());
    }, 250);
    return () => clearTimeout(t);
  }, [q, triada]);

  if (triada) {
    return (
      <div className="flex items-center gap-2 bg-accent-tint text-accent-ink text-sm font-medium px-3 py-2 rounded-lg">
        <span>{etiqueta}: <strong>{triada.displayName}</strong></span>
        <button type="button" onClick={() => onTria(null)} className="ml-auto hover:opacity-70 cursor-pointer" aria-label="Treu">✕</button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <Input label={etiqueta} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nom" />
      {res.length > 0 && (
        <ul className="rounded-xl border border-border divide-y divide-border bg-surface">
          {res.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => { onTria({ id: r.id, displayName: r.displayName }); setQ(''); }} className="w-full text-left px-3 py-2 text-sm hover:bg-surface-2 cursor-pointer">
                {r.displayName}<span className="text-ink-3">{r.club ? ` · ${r.club}` : ''}{r.barrufNumero !== null ? ` · BARRUF #${r.barrufNumero}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
