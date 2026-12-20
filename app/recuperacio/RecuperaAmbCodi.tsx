'use client';

import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { readError } from '@/lib/http';

export default function RecuperaAmbCodi() {
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [fet, setFet] = useState(false);

  async function envia(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    const r = await fetch('/api/password-reset', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, code, password }) });
    if (r.ok) setFet(true); else setError(await readError(r, 'No s’ha pogut restablir'));
    setOcupat(false);
  }

  if (fet) {
    return (
      <p className="text-sm text-win">
        Contrasenya canviada. <Link href="/login" className="font-semibold underline">Entra amb la nova</Link>
      </p>
    );
  }
  return (
    <form onSubmit={envia} className="space-y-3">
      <Input label="Usuari" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
      <Input label="Codi de recuperació" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXX-XXXXX" autoComplete="off" required />
      <Input label="Contrasenya nova" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} hint="Mínim 6 caràcters" />
      {error && <p role="alert" className="text-sm text-loss">{error}</p>}
      <Button type="submit" loading={ocupat}>Canvia la contrasenya</Button>
    </form>
  );
}
