'use client';

import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { readError } from '@/lib/http';

export default function RestableixContrasenya({ token, nom }: { token: string; nom: string }) {
  const [password, setPassword] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');
  const [fet, setFet] = useState(false);

  async function envia(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    const r = await fetch('/api/password-reset', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }) });
    if (r.ok) setFet(true); else setError(await readError(r, 'No s’ha pogut canviar la contrasenya'));
    setOcupat(false);
  }

  return (
    <Card>
      {fet ? (
        <p className="text-sm text-win">Contrasenya canviada. <Link href="/login" className="font-semibold underline">Entra amb la nova</Link></p>
      ) : (
        <form onSubmit={envia} className="space-y-3">
          <p className="text-sm text-ink-2">Hola, <strong>{nom}</strong>. Escriu la contrasenya nova.</p>
          <Input label="Contrasenya nova" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} hint="Mínim 6 caràcters" />
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <Button type="submit" loading={ocupat}>Canvia la contrasenya</Button>
        </form>
      )}
    </Card>
  );
}
