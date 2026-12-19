'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { readError } from '@/lib/http';

export default function AcceptaInvitacio({ token, nom }: { token: string; nom: string }) {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');

  async function crea(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    const r = await fetch('/api/invitations', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, username, password }) });
    if (r.ok) { router.push('/preferencies'); router.refresh(); return; }
    setError(await readError(r, 'No s’ha pogut crear el compte'));
    setOcupat(false);
  }

  return (
    <Card>
      <form onSubmit={crea} className="space-y-3">
        <p className="text-sm text-ink-2">Hola, <strong>{nom}</strong>! Tria un usuari i una contrasenya. El teu historial als campionats ja hi és.</p>
        <Input label="Usuari" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} maxLength={40} hint="Entre 3 i 40 caràcters, sense espais." />
        <Input label="Contrasenya" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} hint="Mínim 6 caràcters" />
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <Button type="submit" loading={ocupat}>Crea el compte</Button>
      </form>
    </Card>
  );
}
