'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { ConsentimentContacte } from '@/components/ContacteTelefon';
import { readError } from '@/lib/http';
import type { Role } from '@/db/types';

interface Dades { username: string; displayName: string; fullName: string | null; alias: string | null; club: string | null; email: string | null; barrufNumero: number | null }

/** Dades pròpies, contacte i consentiment, contrasenya i esborrat (només amb compte). */
export default function PerfilClient({ rol }: { rol: Role }) {
  return (
    <div className="space-y-5">
      <DadesPersonals />
      <ConsentimentContacte />
      <Contrasenya />
      <CodisRecuperacio />
      {rol === 'user' && <EsborraDades />}
    </div>
  );
}

function DadesPersonals() {
  const [d, setD] = useState<Dades | null>(null);
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  useEffect(() => {
    fetch('/api/account/profile', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => {});
  }, []);
  if (!d) return null;

  const camp = (k: 'displayName' | 'fullName' | 'alias' | 'club' | 'email') => ({
    value: d[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setD({ ...d, [k]: e.target.value }); setDesat(false); },
  });

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    if (!d) return;
    setOcupat(true);
    setError('');
    const r = await fetch('/api/account/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: d.displayName, fullName: d.fullName ?? '', alias: d.alias ?? '', club: d.club ?? '', email: d.email ?? '' }),
    });
    if (r.ok) setDesat(true); else setError(await readError(r, 'Error en desar'));
    setOcupat(false);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Les meves dades</CardTitle></CardHeader>
      <form onSubmit={desa} className="space-y-3">
        <p className="text-xs text-ink-3">Usuari: @{d.username}{d.barrufNumero !== null ? ` · BARRUF #${d.barrufNumero}` : ' · sense vincle amb el BARRUF (ho fa l’organització)'}</p>
        <Input label="Nom" required {...camp('displayName')} />
        <Input label="Nom complet (opcional)" {...camp('fullName')} />
        <Input label="Àlies (opcional)" {...camp('alias')} />
        <Input label="Club (opcional)" {...camp('club')} />
        <Input label="Correu (opcional)" type="email" hint="Privat: només el veus tu." {...camp('email')} />
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        {desat && <p className="text-sm text-win">Desat.</p>}
        <Button type="submit" loading={ocupat}>Desa</Button>
      </form>
    </Card>
  );
}

function Contrasenya() {
  const [actual, setActual] = useState('');
  const [nova, setNova] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function canvia(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    setDesat(false);
    const r = await fetch('/api/account/password', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: actual, next: nova }) });
    if (r.ok) { setDesat(true); setActual(''); setNova(''); } else setError(await readError(r, 'Error en canviar la contrasenya'));
    setOcupat(false);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Contrasenya</CardTitle></CardHeader>
      <form onSubmit={canvia} className="space-y-3">
        <Input label="Contrasenya actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} required />
        <Input label="Contrasenya nova" type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} hint="Mínim 6 caràcters" required />
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        {desat && <p className="text-sm text-win">Contrasenya canviada.</p>}
        <Button type="submit" loading={ocupat}>Canvia la contrasenya</Button>
      </form>
    </Card>
  );
}

function EsborraDades() {
  const router = useRouter();
  const [obert, setObert] = useState(false);
  const [password, setPassword] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');

  async function esborra(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    const r = await fetch('/api/account/anonymize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (r.ok) { router.push('/'); router.refresh(); return; }
    setError(await readError(r, 'Error en esborrar'));
    setOcupat(false);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Esborra les meves dades</CardTitle></CardHeader>
      <p className="text-sm text-ink-3 mb-3">
        S’esborren el teu nom, contacte i compte. Els resultats dels campionats es conserven, però ja no s’associen a tu (apareixeràs com a «Jugador anònim»). No es pot desfer.
      </p>
      {!obert ? (
        <Button variant="danger" onClick={() => setObert(true)}>Esborra…</Button>
      ) : (
        <form onSubmit={esborra} className="space-y-3">
          <Input label="Confirma amb la teva contrasenya" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" variant="danger" loading={ocupat}>Esborra definitivament</Button>
            <Button type="button" variant="ghost" onClick={() => { setObert(false); setPassword(''); }}>Cancel·la</Button>
          </div>
        </form>
      )}
    </Card>
  );
}

function CodisRecuperacio() {
  const [restants, setRestants] = useState<number | null>(null);
  const [obert, setObert] = useState(false);
  const [password, setPassword] = useState('');
  const [codis, setCodis] = useState<string[] | null>(null);
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/account/recovery-codes', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setRestants(d.restants)).catch(() => {});
  }, []);

  async function genera(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    const r = await fetch('/api/account/recovery-codes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (r.ok) { const d = await r.json(); setCodis(d.codes); setRestants(d.codes.length); setObert(false); setPassword(''); }
    else setError(await readError(r, 'No s’han pogut generar'));
    setOcupat(false);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Codis de recuperació</CardTitle></CardHeader>
      <p className="text-sm text-ink-3 mb-3">
        Si oblides la contrasenya, amb un d’aquests codis la pots restablir tu mateix (cada codi serveix una sola vegada). Desa’ls en un lloc segur.
        {restants !== null && <> Et {restants === 1 ? 'queda' : 'queden'} <strong>{restants}</strong>.</>}
      </p>
      {codis && (
        <div className="rounded-xl bg-surface-2 p-3 mb-3 space-y-2">
          <p className="text-xs text-loss font-medium">Només es mostren ara. Copia’ls o fes-ne una captura.</p>
          <ul className="grid grid-cols-2 gap-1 font-mono text-sm text-ink select-all">
            {codis.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      )}
      {!obert ? (
        <Button variant="secondary" onClick={() => { setObert(true); setCodis(null); }}>{restants ? 'Genera codis nous' : 'Genera codis'}</Button>
      ) : (
        <form onSubmit={genera} className="space-y-3">
          <p className="text-xs text-ink-3">Els codis anteriors deixaran de valer.</p>
          <Input label="Confirma amb la teva contrasenya" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" loading={ocupat}>Genera</Button>
            <Button type="button" variant="ghost" onClick={() => { setObert(false); setPassword(''); }}>Cancel·la</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
