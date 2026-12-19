'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { readError } from '@/lib/http';

export interface IdentitatDispositiu {
  entryId: string;
  name: string;
  tournament: string;
  teCompte: boolean;
  solicitud: 'pending' | 'approved' | 'rejected' | 'completed' | null;
}

/**
 * Sol·licitud de compte per a convidats. Parteix del «Sóc jo» d'aquest
 * dispositiu (declarat, no demostrat): l'organització del campionat ho verifica
 * pel contacte que deixes abans de donar-te un enllaç per crear el compte.
 */
export default function SolicitaCompte({ identitats }: { identitats: IdentitatDispositiu[] }) {
  const router = useRouter();
  const [entryId, setEntryId] = useState(identitats.find((i) => !i.teCompte)?.entryId ?? '');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState('');

  if (identitats.length === 0) {
    return (
      <Card className="space-y-2">
        <CardHeader><CardTitle>Vols un compte?</CardTitle></CardHeader>
        <p className="text-sm text-ink-3">
          Per demanar-lo, primer digues qui ets en un campionat (l’opció «Sóc jo» a l’inici del campionat) i torna aquí.
        </p>
        <Link href="/login" className="text-sm font-semibold text-accent-ink hover:underline">Ja tinc compte: entra</Link>
      </Card>
    );
  }

  const triada = identitats.find((i) => i.entryId === entryId);
  const aquestaTeCompte = identitats.every((i) => i.teCompte);

  async function envia(e: React.FormEvent) {
    e.preventDefault();
    setOcupat(true);
    setError('');
    const r = await fetch('/api/account-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entryId, contact, message }),
    });
    if (r.ok) router.refresh();
    else setError(await readError(r, 'Error en enviar la sol·licitud'));
    setOcupat(false);
  }

  return (
    <Card className="space-y-3">
      <CardHeader><CardTitle>Vols un compte?</CardTitle></CardHeader>
      {aquestaTeCompte ? (
        <>
          <p className="text-sm text-ink-3">{identitats[0].name} ja té compte.</p>
          <Link href="/login" className="text-sm font-semibold text-accent-ink hover:underline">Entra amb el teu usuari</Link>
        </>
      ) : triada?.solicitud === 'pending' || triada?.solicitud === 'approved' ? (
        <p className="text-sm text-ink-2">
          Sol·licitud enviada per a <strong>{triada.name}</strong>. L’organització de «{triada.tournament}» et contactarà amb un enllaç per crear el compte.
        </p>
      ) : (
        <form onSubmit={envia} className="space-y-3">
          <p className="text-sm text-ink-3">
            Amb un compte pots editar les teves dades, veure tots els teus campionats i gestionar el contacte. L’organització ho ha d’aprovar, i et farà arribar un enllaç.
          </p>
          {identitats.filter((i) => !i.teCompte).length > 1 ? (
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium text-ink-2">Qui ets</span>
              <select value={entryId} onChange={(e) => setEntryId(e.target.value)} className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink">
                {identitats.filter((i) => !i.teCompte).map((i) => <option key={i.entryId} value={i.entryId}>{i.name} · {i.tournament}</option>)}
              </select>
            </label>
          ) : (
            <p className="text-sm text-ink">Sol·licitud per a <strong>{triada?.name}</strong> ({triada?.tournament}).</p>
          )}
          {triada?.solicitud === 'rejected' && <p className="text-sm text-loss">L’anterior sol·licitud va ser rebutjada. Pots tornar-ho a provar.</p>}
          <Input label="Contacte (telèfon o correu)" value={contact} onChange={(e) => setContact(e.target.value)} required maxLength={200} hint="Només el veu l’organització, per verificar que ets tu." />
          <Input label="Missatge (opcional)" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} />
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <Button type="submit" loading={ocupat} disabled={!entryId}>Sol·licita el compte</Button>
        </form>
      )}
    </Card>
  );
}
