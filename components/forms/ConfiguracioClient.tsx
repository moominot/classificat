'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { readError } from '@/lib/http';
import { AI_MODELS } from '@/lib/ai-models';
import ActualitzarApp from './ActualitzarApp';

export default function ConfiguracioClient({
  barrufApiUrl,
  barrufApiKeyConfigured,
  anthropicKeySource: anthropicKeySourceInicial,
  anthropicModel: anthropicModelInicial,
  publicBaseUrl: publicBaseUrlInicial,
  isSuperadmin,
}: {
  barrufApiUrl: string;
  barrufApiKeyConfigured: boolean;
  anthropicKeySource: 'setting' | 'env' | 'none';
  anthropicModel: string;
  publicBaseUrl: string;
  isSuperadmin: boolean;
}) {
  const router = useRouter();
  const [apiUrl, setApiUrl] = useState(barrufApiUrl);
  const [apiKey, setApiKey] = useState('');
  const [publicBaseUrl, setPublicBaseUrl] = useState(publicBaseUrlInicial);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  const [test, setTest] = useState<{ status: 'idle' | 'loading' | 'ok' | 'error'; message?: string }>({
    status: 'idle',
  });

  // Clau de l'API d'Anthropic (lectura de fotos amb Claude)
  const [anthropicModel, setAnthropicModel] = useState(anthropicModelInicial);
  const [anthropicKey, setAnthropicKey] = useState('');
  const [anthropicSource, setAnthropicSource] = useState(anthropicKeySourceInicial);
  const [anthropicMsg, setAnthropicMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [anthropicLoading, setAnthropicLoading] = useState(false);

  async function patchAnthropic(body: Record<string, unknown>, okText: string) {
    setAnthropicLoading(true);
    setAnthropicMsg(null);
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      setAnthropicSource(data.anthropicKeySource);
      if (data.anthropicModel) setAnthropicModel(data.anthropicModel);
      setAnthropicKey('');
      setAnthropicMsg({ ok: true, text: okText });
      router.refresh();
    } else {
      setAnthropicMsg({ ok: false, text: await readError(res, 'Error en desar la clau') });
    }
    setAnthropicLoading(false);
  }

  const fileRef = useRef<HTMLInputElement>(null);
  const [dbState, setDbState] = useState<{ status: 'idle' | 'loading' | 'restarting' | 'error'; message?: string }>({
    status: 'idle',
  });

  /** Espera que l'app tornï a respondre després del reinici i va a l'entrada. */
  async function waitForRestart() {
    setDbState({ status: 'restarting', message: "Base de dades importada. L'aplicació es reinicia…" });
    await new Promise((r) => setTimeout(r, 2500));
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch('/login', { cache: 'no-store' });
        if (res.ok) {
          window.location.href = '/login';
          return;
        }
      } catch {
        // encara reiniciant-se
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    setDbState({
      status: 'error',
      message: "L'aplicació no ha tornat a respondre. Si no corre amb reinici automàtic (Docker), arrenca-la a mà.",
    });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ok = window.confirm(
      `Importar "${file.name}" SUBSTITUIRÀ totes les dades actuals (competicions, comptes, resultats) ` +
        `i reiniciarà l'aplicació. Se'n fa una còpia automàtica de l'actual al servidor.\n\nVols continuar?`
    );
    if (!ok) return;

    setDbState({ status: 'loading' });
    try {
      const res = await fetch('/api/database/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      if (!res.ok) {
        setDbState({ status: 'error', message: await readError(res, "No s'ha pogut importar la base de dades") });
        return;
      }
    } catch {
      setDbState({ status: 'error', message: "No s'ha pogut enviar el fitxer" });
      return;
    }
    await waitForRestart();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSaved(false);

    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ barrufApiUrl: apiUrl.trim(), barrufApiKey: apiKey.trim() || undefined, publicBaseUrl: publicBaseUrl.trim() }),
    });

    if (res.ok) {
      setApiKey('');
      setSaved(true);
      router.refresh();
    } else {
      setError(await readError(res, 'Error en desar la configuració'));
    }
    setLoading(false);
  }

  async function handleTest() {
    setTest({ status: 'loading' });
    const base = apiUrl.trim().replace(/\/+$/, '');
    if (!base) {
      setTest({ status: 'error', message: "Cal l'adreça de l'API" });
      return;
    }
    try {
      const res = await fetch(`${base}/barruf`);
      if (!res.ok) {
        setTest({ status: 'error', message: `L'adreça respon amb un error (${res.status})` });
        return;
      }
      const data = await res.json();
      setTest({
        status: 'ok',
        message: `Edició ${data.edicio} · temporada ${data.temporada} (${data.jugadors?.length ?? 0} jugadors)`,
      });
    } catch {
      setTest({ status: 'error', message: 'No s\'ha pogut connectar amb aquesta adreça' });
    }
  }

  return (
    <div className="space-y-5 max-w-xl">
      <div>
        <h1 className="font-display text-xl font-bold text-ink">Servidor</h1>
        <p className="text-sm text-ink-3 mt-1">Ajustos de tota l&apos;aplicació (no d&apos;un campionat): connexió amb el BARRUF i còpia de seguretat.</p>
      </div>

      {isSuperadmin && (
      <Card>
        <CardHeader><CardTitle>Connexió amb el BARRUF</CardTitle></CardHeader>
        <p className="text-sm text-ink-3 -mt-2 mb-4">
          Permet cercar jugadors del registre del BARRUF en donar-los d&apos;alta a un campionat, i
          enviar-hi els resultats perquè un gestor els revisi. La clau es crea des de
          <span className="font-medium text-ink-2"> Gestió › Connexions</span> al programa del BARRUF.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <Input
            label="Adreça de l'API"
            value={apiUrl}
            onChange={(e) => setApiUrl(e.target.value)}
            placeholder="https://.../api/v1"
          />
          <Input
            label="Adreça pública d'aquesta aplicació"
            value={publicBaseUrl}
            onChange={(e) => setPublicBaseUrl(e.target.value)}
            placeholder="https://classificat.exemple.cat"
          />
          <p className="text-xs text-ink-3 -mt-1">
            Els enllaços a les imatges (full i tauler) enviats al BARRUF han de ser públics. Sense adreça no
            s&apos;envien. Si ho deixes en blanc, s&apos;aprèn de la primera vegada que s&apos;envia des d&apos;una adreça no local.
          </p>
          <Input
            label="Clau d'aplicació"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={barrufApiKeyConfigured ? '•••••••• (configurada — deixa-ho en blanc per no canviar-la)' : 'barruf_…'}
          />

          {error && <p className="text-sm text-loss">{error}</p>}
          {saved && <p className="text-sm text-win">Configuració desada.</p>}

          <div className="flex items-center gap-2 flex-wrap">
            <Button type="submit" loading={loading}>Desa</Button>
            <Button type="button" variant="secondary" onClick={handleTest} loading={test.status === 'loading'}>
              Prova la connexió
            </Button>
          </div>

          {test.status === 'ok' && <p className="text-sm text-win">{test.message}</p>}
          {test.status === 'error' && <p className="text-sm text-loss">{test.message}</p>}
        </form>
      </Card>
      )}

      {isSuperadmin && (
      <Card>
        <CardHeader><CardTitle>Claude (lectura de fotos)</CardTitle></CardHeader>
        <p className="text-sm text-ink-3 -mt-2 mb-4">
          Clau de l&apos;API d&apos;Anthropic per llegir el full de puntuació, i comptar les fitxes del tauler, a
          partir de les fotos. Es crea a la consola d&apos;Anthropic (API keys); té cost per ús. Si no n&apos;hi
          poses cap aquí, es fa servir la variable d&apos;entorn <code>ANTHROPIC_API_KEY</code> del servidor.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (anthropicKey.trim()) patchAnthropic({ anthropicApiKey: anthropicKey.trim() }, 'Clau desada.');
          }}
          className="space-y-3"
        >
          <p className="text-sm">
            Estat:{' '}
            {anthropicSource === 'setting' && <span className="text-win font-medium">configurada (desada aquí)</span>}
            {anthropicSource === 'env' && <span className="text-win font-medium">configurada per variable d&apos;entorn</span>}
            {anthropicSource === 'none' && <span className="text-loss font-medium">sense configurar</span>}
          </p>
          <div>
            <label className="block text-sm font-medium text-ink-2 mb-1">Model</label>
            <select
              value={anthropicModel}
              disabled={anthropicLoading}
              onChange={(e) => {
                setAnthropicModel(e.target.value);
                patchAnthropic({ anthropicModel: e.target.value }, 'Model desat.');
              }}
              className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-surface text-ink"
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>{m.label} — {m.price}</option>
              ))}
            </select>
            <p className="text-xs text-ink-3 mt-1">
              Preus d&apos;entrada / sortida per milió de tokens. Prova&apos;l amb fotos reals abans de canviar-lo.
            </p>
          </div>
          <Input
            label="Clau de l'API d'Anthropic"
            type="password"
            autoComplete="off"
            value={anthropicKey}
            onChange={(e) => setAnthropicKey(e.target.value)}
            placeholder={anthropicSource === 'setting' ? '•••••••• (deixa-ho en blanc per no canviar-la)' : 'sk-ant-…'}
          />
          {anthropicMsg && <p className={`text-sm ${anthropicMsg.ok ? 'text-win' : 'text-loss'}`}>{anthropicMsg.text}</p>}
          <div className="flex items-center gap-2 flex-wrap">
            <Button type="submit" loading={anthropicLoading} disabled={!anthropicKey.trim()}>Desa</Button>
            {anthropicSource === 'setting' && (
              <Button
                type="button"
                variant="secondary"
                className="text-loss"
                disabled={anthropicLoading}
                onClick={() => patchAnthropic({ clearAnthropicApiKey: true }, 'Clau esborrada.')}
              >
                Esborra la clau
              </Button>
            )}
          </div>
        </form>
      </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Còpia de seguretat de la base de dades</CardTitle></CardHeader>
        <p className="text-sm text-ink-3 -mt-2 mb-4">
          Exporta tota la base de dades en un fitxer, o importa'n una per substituir l&apos;actual
          (p. ex. en passar a un altre ordinador). Les imatges pujades no hi van incloses. El fitxer
          conté els comptes i les claus (BARRUF i Anthropic): guarda&apos;l amb cura.
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <a href="/api/database/export" download>
            <Button type="button" variant="secondary">Exporta la BD</Button>
          </a>
          <Button
            type="button"
            variant="danger"
            loading={dbState.status === 'loading'}
            disabled={dbState.status === 'restarting'}
            onClick={() => fileRef.current?.click()}
          >
            Importa una BD…
          </Button>
          <input ref={fileRef} type="file" accept=".db,.sqlite,.sqlite3" className="hidden" onChange={handleImport} />
        </div>
        {dbState.status === 'restarting' && <p className="text-sm text-win mt-3">{dbState.message}</p>}
        {dbState.status === 'error' && <p className="text-sm text-loss mt-3">{dbState.message}</p>}
      </Card>

      {isSuperadmin && <ActualitzarApp />}
    </div>
  );
}
