'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Badge from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { readError } from '@/lib/http';
import { slugify } from '@/lib/short-path';
import type { PresencePendingAs, StandingsMode, TournamentAccent, TournamentStatus, TournamentVisibility } from '@/db/types';

const ESTATS: { value: TournamentStatus; label: string }[] = [
  { value: 'draft', label: 'Esborrany' },
  { value: 'registration', label: 'Inscripcions obertes' },
  { value: 'active', label: 'En joc' },
  { value: 'finished', label: 'Acabada' },
];

/** Dades que es mostren a l'inici; les que es deixen en blanc no hi surten. */
export interface InfoPublica {
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  info: string | null;
}

const MODES: { value: StandingsMode; label: string; hint: string }[] = [
  { value: 'closed_rounds', label: 'Només rondes tancades', hint: 'Cada fase decideix si hi compta també la ronda oberta (vegeu Fases).' },
  { value: 'live', label: 'En temps real', hint: 'Compten tots els resultats, també els de la ronda oberta, a totes les fases.' },
  { value: 'frozen_at', label: 'Congelada', hint: 'Es mostra tal com era en acabar una ronda concreta.' },
  { value: 'hidden', label: 'Amagada', hint: 'Els jugadors no veuen cap classificació. Qui gestiona la competició la veu sempre.' },
];

interface CompteAdmin {
  id: string;
  username: string;
  role: string;
  displayName: string;
}

interface Admins {
  owner: CompteAdmin | null;
  admins: CompteAdmin[];
  candidates: CompteAdmin[];
}

/**
 * Ajustos de la competició, agrupats per funcionalitat. Cada grup es desa pel
 * seu compte, perquè un error en un no deixi els altres a mig fer.
 */
export default function AjustosClient({
  tournamentId,
  nom,
  adrecaCurta,
  estat,
  inscripcioEnJoc,
  trobades,
  visibilitat,
  currentAccountId,
  pendentsCompten,
  preguntaPresencia,
  diferenciaBye,
  infoPublica,
  cartell,
  imatgeFons,
  colorTema,
}: {
  tournamentId: string;
  nom: string;
  adrecaCurta: string | null;
  estat: TournamentStatus;
  inscripcioEnJoc: boolean;
  trobades: boolean;
  infoPublica: InfoPublica;
  cartell: string | null;
  imatgeFons: string | null;
  colorTema: TournamentAccent | null;
  visibilitat: TournamentVisibility;
  currentAccountId: string;
  pendentsCompten: PresencePendingAs;
  preguntaPresencia: boolean;
  diferenciaBye: number;
}) {
  const [seccio, setSeccio] = useState<'identitat' | 'regles' | 'gestio'>('identitat');
  const SECCIONS = [
    { id: 'identitat', label: 'Identitat' },
    { id: 'regles', label: 'Regles i publicació' },
    { id: 'gestio', label: 'Gestió' },
  ] as const;

  return (
    <div className="space-y-6 max-w-3xl">
      <nav className="flex gap-1.5 overflow-x-auto" aria-label="Seccions dels ajustos">
        {SECCIONS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setSeccio(x.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              seccio === x.id ? 'bg-accent text-surface' : 'bg-surface-2 text-ink-2 hover:text-ink'
            }`}
          >
            {x.label}
          </button>
        ))}
      </nav>

      {seccio === 'identitat' && (
        <>
          <General tournamentId={tournamentId} nom={nom} adrecaCurta={adrecaCurta} estat={estat} inscripcioEnJoc={inscripcioEnJoc} trobades={trobades} />
          <Informacio tournamentId={tournamentId} infoPublica={infoPublica} />
          <ColorTema tournamentId={tournamentId} inicial={colorTema} />
          <ImatgeCampionat
            tournamentId={tournamentId}
            kind="poster"
            inicial={cartell}
            titol="Cartell"
            descripcio="Es mostra a l'inici del campionat. JPG, PNG o WebP, fins a 8 MB."
          />
          <ImatgeCampionat
            tournamentId={tournamentId}
            kind="background"
            inicial={imatgeFons}
            titol="Imatge de fons"
            descripcio="Va molt atenuada darrere de totes les pàgines del campionat. Si no n'hi poses cap, hi fa de fons el cartell."
          />
        </>
      )}

      {seccio === 'regles' && (
        <>
          <ClassificacioPublica tournamentId={tournamentId} visibilitat={visibilitat} />
          <Bye tournamentId={tournamentId} diferenciaBye={diferenciaBye} />
          <PublicacioRondes tournamentId={tournamentId} visibilitat={visibilitat} />
          <PresenciaRondes tournamentId={tournamentId} pendentsCompten={pendentsCompten} preguntaPresencia={preguntaPresencia} />
        </>
      )}

      {seccio === 'gestio' && (
        <>
          <Administradors tournamentId={tournamentId} currentAccountId={currentAccountId} />
          <Plantilles tournamentId={tournamentId} nom={nom} />
          <CopiaSwissPerfect tournamentId={tournamentId} />
          <DescarregaXlsx tournamentId={tournamentId} />
          <ZonaPerill tournamentId={tournamentId} nom={nom} />
        </>
      )}
    </div>
  );
}

// ─── Peces comunes ────────────────────────────────────────────────────────────

function Grup({ titol, descripcio, children }: { titol: string; descripcio?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display font-bold text-ink">{titol}</h2>
        {descripcio && <p className="text-sm text-ink-3">{descripcio}</p>}
      </div>
      <Card className="space-y-4">{children}</Card>
    </section>
  );
}

function Interruptor({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 accent-current text-accent"
      />
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="block text-xs text-ink-3">{hint}</span>
      </span>
    </label>
  );
}

function PeuDesar({ loading, error, desat, onSave }: { loading: boolean; error: string; desat: boolean; onSave: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <Button size="sm" onClick={onSave} loading={loading}>Desar</Button>
      {desat && !error && <span className="text-sm text-ink-3">Desat.</span>}
      {error && <span className="text-sm text-loss">{error}</span>}
    </div>
  );
}

/** PATCH de la competició; torna l'error ja llegit, o '' si ha anat bé. */
async function patchCompeticio(tournamentId: string, body: object): Promise<string> {
  const res = await fetch(`/api/tournaments/${tournamentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.ok ? '' : readError(res, 'Error en desar');
}

// ─── Grups ────────────────────────────────────────────────────────────────────

function General({
  tournamentId,
  nom,
  adrecaCurta,
  estat,
  inscripcioEnJoc,
  trobades,
}: {
  tournamentId: string;
  nom: string;
  adrecaCurta: string | null;
  estat: TournamentStatus;
  inscripcioEnJoc: boolean;
  trobades: boolean;
}) {
  const router = useRouter();
  const [nomNou, setNomNou] = useState(nom);
  const [curta, setCurta] = useState(adrecaCurta ?? '');
  const [origen, setOrigen] = useState('');
  useEffect(() => setOrigen(window.location.origin), []);
  const [estatNou, setEstatNou] = useState<TournamentStatus>(estat);
  const [enJoc, setEnJoc] = useState(inscripcioEnJoc);
  const [trobadesActives, setTrobadesActives] = useState(trobades);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function desa() {
    if (!nomNou.trim()) {
      setError('El nom no pot ser buit');
      return;
    }
    setLoading(true);
    setDesat(false);
    const err = await patchCompeticio(tournamentId, { name: nomNou.trim(), status: estatNou, shortPath: curta, lateRegistration: enJoc, meetupsEnabled: trobadesActives });
    setError(err);
    setDesat(!err);
    setLoading(false);
    if (!err) {
      setCurta(slugify(curta));
      router.refresh();
    }
  }

  return (
    <Grup titol="General">
      <Input label="Nom de la competició" value={nomNou} onChange={(e) => setNomNou(e.target.value)} />
      <Input
        label="Adreça curta"
        value={curta}
        onChange={(e) => setCurta(e.target.value)}
        placeholder="p. ex. open-soller"
        hint={
          slugify(curta)
            ? `Els jugadors hi podran entrar amb ${origen}/${slugify(curta)}. També la faran servir el QR i l'enllaç de Compartir.`
            : "Opcional. Un nom senzill per a l'enllaç, en lloc de l'identificador llarg."
        }
      />
      <Select
        label="Estat"
        value={estatNou}
        onChange={(e) => setEstatNou(e.target.value as TournamentStatus)}
        hint={
          estatNou === 'registration'
            ? "Els jugadors veuran a l'inici un formulari per inscriure's. Les sol·licituds s'han de validar a Jugadors."
            : undefined
        }
      >
        {ESTATS.map((e) => (
          <option key={e.value} value={e.value}>{e.label}</option>
        ))}
      </Select>
      <Interruptor
        label="Permetre inscripcions mentre el campionat és en joc"
        hint="Per als jugadors que s'incorporen entre rondes: a l'inici veuran el formulari per inscriure's (com amb «Inscripcions obertes») i les sol·licituds s'han de validar a Jugadors. Només té efecte amb l'estat «En joc»."
        value={enJoc}
        onChange={setEnJoc}
      />
      <Interruptor
        label="Trobades (mòdul opcional)"
        hint="Per a lligues amb jornades presencials: apareix la pestanya «Trobades», on els jugadors confirmen si hi seran i contra qui juguen."
        value={trobadesActives}
        onChange={setTrobadesActives}
      />
      <PeuDesar loading={loading} error={error} desat={desat} onSave={desa} />
    </Grup>
  );
}

function Informacio({ tournamentId, infoPublica }: { tournamentId: string; infoPublica: InfoPublica }) {
  const router = useRouter();
  const [lloc, setLloc] = useState(infoPublica.location ?? '');
  const [inici, setInici] = useState(infoPublica.startDate ?? '');
  const [final, setFinal] = useState(infoPublica.endDate ?? '');
  const [info, setInfo] = useState(infoPublica.info ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function desa() {
    setLoading(true);
    setDesat(false);
    const err = await patchCompeticio(tournamentId, { location: lloc, startDate: inici, endDate: final, info });
    setError(err);
    setDesat(!err);
    setLoading(false);
    if (!err) router.refresh();
  }

  return (
    <Grup titol="Informació" descripcio="Es mostra a l'inici del campionat. El que es deixi en blanc no surt.">
      <Input
        label="Lloc"
        value={lloc}
        onChange={(e) => setLloc(e.target.value)}
        placeholder="P. ex. Casal de Cultura, Sóller"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Data d'inici" type="date" value={inici} onChange={(e) => setInici(e.target.value)} />
        <Input
          label="Data de final"
          type="date"
          value={final}
          min={inici || undefined}
          onChange={(e) => setFinal(e.target.value)}
          hint="Si és d'un sol dia, deixa-la en blanc."
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="info-extra" className="text-sm font-medium text-ink-2">Informació addicional</label>
        <textarea
          id="info-extra"
          value={info}
          onChange={(e) => setInfo(e.target.value)}
          rows={5}
          placeholder="Reglament, horaris, preu, enllaços…"
          className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink placeholder:text-ink-3 bg-surface focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
        />
        <p className="text-xs text-ink-3">Els enllaços (https://…) es podran clicar.</p>
      </div>
      <PeuDesar loading={loading} error={error} desat={desat} onSave={desa} />
    </Grup>
  );
}

const COLORS_TEMA: Array<{ valor: TournamentAccent | null; nom: string; mostra: string }> = [
  { valor: null, nom: 'Per defecte', mostra: 'oklch(64% 0.18 45)' },
  { valor: 'orange', nom: 'Taronja', mostra: 'oklch(78% 0.1 60)' },
  { valor: 'green', nom: 'Verd', mostra: 'oklch(78% 0.09 150)' },
  { valor: 'blue', nom: 'Blau', mostra: 'oklch(78% 0.08 245)' },
  { valor: 'gray', nom: 'Gris', mostra: 'oklch(78% 0.012 260)' },
];

/** Color del tema del campionat: l'accent i un fons pàlid, per a tothom qui el miri. */
function ColorTema({ tournamentId, inicial }: { tournamentId: string; inicial: TournamentAccent | null }) {
  const router = useRouter();
  const [color, setColor] = useState(inicial);
  const [error, setError] = useState('');

  async function tria(valor: TournamentAccent | null) {
    const anterior = color;
    setColor(valor);
    const err = await patchCompeticio(tournamentId, { accent: valor });
    setError(err);
    if (err) setColor(anterior);
    else router.refresh();
  }

  return (
    <Grup titol="Color del tema" descripcio="Canvia el color d'accent i el fons de les pàgines d'aquest campionat. Tons pàlids.">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color del tema">
        {COLORS_TEMA.map((c) => (
          <button
            key={c.nom}
            type="button"
            role="radio"
            aria-checked={color === c.valor}
            onClick={() => tria(c.valor)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm cursor-pointer transition-colors ${
              color === c.valor ? 'border-accent-ink text-ink font-medium' : 'border-border text-ink-2 hover:border-accent'
            }`}
          >
            <span className="w-4 h-4 rounded-full border border-border" style={{ background: c.mostra }} />
            {c.nom}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-loss">{error}</p>}
    </Grup>
  );
}

/**
 * Cartell i imatge de fons del campionat. El cartell es veu a l'inici; la
 * imatge de fons, molt atenuada, darrere de totes les pàgines (si no n'hi ha,
 * hi fa de fons el cartell).
 */
function ImatgeCampionat({
  tournamentId,
  kind,
  inicial,
  titol,
  descripcio,
}: {
  tournamentId: string;
  kind: 'poster' | 'background';
  inicial: string | null;
  titol: string;
  descripcio: string;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(inicial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endpoint = `/api/tournaments/${tournamentId}/poster?kind=${kind}`;

  async function puja(file: File) {
    setLoading(true);
    setError('');
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(endpoint, { method: 'POST', body: form });
    if (res.ok) {
      setUrl(((await res.json()) as { url: string }).url);
      router.refresh();
    } else {
      setError(await readError(res, "No s'ha pogut pujar la imatge"));
    }
    setLoading(false);
  }

  async function treu() {
    setLoading(true);
    setError('');
    const res = await fetch(endpoint, { method: 'DELETE' });
    if (res.ok) {
      setUrl(null);
      router.refresh();
    } else {
      setError(await readError(res, "No s'ha pogut treure la imatge"));
    }
    setLoading(false);
  }

  return (
    <Grup titol={titol} descripcio={descripcio}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={titol} className="max-h-64 rounded-xl border border-border" />
      )}
      <div className="flex items-center gap-2 flex-wrap">
        <label className="inline-flex">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={loading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) puja(f);
            }}
          />
          <span className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-xl border border-border bg-surface text-ink cursor-pointer hover:border-accent transition-colors">
            {loading ? 'Pujant…' : url ? 'Canvia la imatge' : 'Puja una imatge'}
          </span>
        </label>
        {url && <Button size="sm" variant="ghost" className="text-loss" onClick={treu} disabled={loading}>Treu-la</Button>}
      </div>
      {error && <p className="text-sm text-loss">{error}</p>}
    </Grup>
  );
}

function ClassificacioPublica({ tournamentId, visibilitat }: { tournamentId: string; visibilitat: TournamentVisibility }) {
  const router = useRouter();
  const [mode, setMode] = useState<StandingsMode>(visibilitat.standingsMode);
  const [ronda, setRonda] = useState(visibilitat.frozenRound?.toString() ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function desa() {
    if (mode === 'frozen_at' && !(parseInt(ronda, 10) >= 0)) {
      setError('Indica fins a quina ronda es congela');
      return;
    }
    setLoading(true);
    setDesat(false);
    const err = await patchCompeticio(tournamentId, {
      visibility: { standingsMode: mode, frozenRound: mode === 'frozen_at' ? parseInt(ronda, 10) : null },
    });
    setError(err);
    setDesat(!err);
    setLoading(false);
    if (!err) router.refresh();
  }

  return (
    <Grup
      titol="Classificació pública"
      descripcio="El que veuen els jugadors. Qui gestiona la competició veu sempre la classificació sencera i en temps real."
    >
      <Select
        label="Mode"
        value={mode}
        onChange={(e) => setMode(e.target.value as StandingsMode)}
        hint={MODES.find((m) => m.value === mode)?.hint}
      >
        {MODES.map((m) => (
          <option key={m.value} value={m.value}>{m.label}</option>
        ))}
      </Select>
      {mode === 'frozen_at' && (
        <Input
          label="Congelada fins a la ronda"
          type="number"
          min={0}
          value={ronda}
          onChange={(e) => setRonda(e.target.value)}
        />
      )}
      <PeuDesar loading={loading} error={error} desat={desat} onSave={desa} />
    </Grup>
  );
}

function Bye({ tournamentId, diferenciaBye }: { tournamentId: string; diferenciaBye: number }) {
  const router = useRouter();
  const [valor, setValor] = useState(diferenciaBye.toString());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function desa() {
    const n = Number(valor);
    if (!Number.isInteger(n) || n < 0) {
      setError('Ha de ser un nombre enter, 0 o més');
      return;
    }
    setLoading(true);
    setDesat(false);
    const err = await patchCompeticio(tournamentId, { byeSpread: n });
    setError(err);
    setDesat(!err);
    setLoading(false);
    if (!err) router.refresh();
  }

  return (
    <Grup
      titol="Bye (descans)"
      descripcio="Qui descansa una ronda la compta com a guanyada. Els punts de classificació del bye es configuren a cada fase."
    >
      <Input
        label="Diferència de punts que suma un bye"
        type="number"
        min={0}
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        hint="Habitualment +50. Posa 0 perquè el bye no afecti la diferència de punts."
      />
      <PeuDesar loading={loading} error={error} desat={desat} onSave={desa} />
    </Grup>
  );
}

function PublicacioRondes({ tournamentId, visibilitat }: { tournamentId: string; visibilitat: TournamentVisibility }) {
  const router = useRouter();
  const [aparellaments, setAparellaments] = useState(visibilitat.pairingsVisible);
  const [resultats, setResultats] = useState(visibilitat.resultsVisible);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function desa() {
    setLoading(true);
    setDesat(false);
    const err = await patchCompeticio(tournamentId, {
      visibility: { pairingsVisible: aparellaments, resultsVisible: resultats },
    });
    setError(err);
    setDesat(!err);
    setLoading(false);
    if (!err) router.refresh();
  }

  return (
    <Grup
      titol="Publicació de rondes"
      descripcio="Valors per defecte: cada ronda els pot sobreescriure des de la seva pantalla."
    >
      <Interruptor
        label="Aparellaments visibles"
        hint="Els jugadors veuen amb qui juguen en cada ronda."
        value={aparellaments}
        onChange={setAparellaments}
      />
      <Interruptor
        label="Resultats visibles"
        hint="Els resultats de les rondes tancades es publiquen i compten a la classificació pública."
        value={resultats}
        onChange={setResultats}
      />
      <PeuDesar loading={loading} error={error} desat={desat} onSave={desa} />
    </Grup>
  );
}

function PresenciaRondes({
  tournamentId,
  pendentsCompten,
  preguntaPresencia,
}: {
  tournamentId: string;
  pendentsCompten: PresencePendingAs;
  preguntaPresencia: boolean;
}) {
  const router = useRouter();
  const [valor, setValor] = useState<PresencePendingAs>(pendentsCompten);
  const [pregunta, setPregunta] = useState(preguntaPresencia);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desat, setDesat] = useState(false);

  async function desa() {
    setLoading(true);
    setDesat(false);
    const err = await patchCompeticio(tournamentId, { presencePendingAs: valor, askPresence: pregunta });
    setError(err);
    setDesat(!err);
    setLoading(false);
    if (!err) router.refresh();
  }

  return (
    <Grup
      titol="Presència a la ronda següent"
      descripcio="Els jugadors diuen si continuen (a l'inici en crear la ronda i en enviar el resultat). Qui no ha dit res és pendent."
    >
      <Interruptor
        label="Preguntar als jugadors si jugaran la ronda següent"
        hint="Controla la targeta de l'inici, el modal i el pas del formulari de resultat. Desactivat, tothom compta com a present (el director pot seguir passant llista)."
        value={pregunta}
        onChange={setPregunta}
      />
      <Select
        label="En aparellar, els pendents compten com a"
        value={valor}
        onChange={(e) => setValor(e.target.value as PresencePendingAs)}
        hint={
          valor === 'present'
            ? "No perjudica qui no té mòbil o no s'hi ha fixat. Seguiràs veient els pendents abans d'aparellar."
            : "Només juga qui ha confirmat. Cal que tothom pugui confirmar (o que el director passi llista)."
        }
      >
        <option value="present">Presents (recomanat)</option>
        <option value="absent">Absents</option>
      </Select>
      <PeuDesar loading={loading} error={error} desat={desat} onSave={desa} />
    </Grup>
  );
}

function Administradors({ tournamentId, currentAccountId }: { tournamentId: string; currentAccountId: string }) {
  const [dades, setDades] = useState<Admins | null>(null);
  const [triat, setTriat] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const carrega = useCallback(async () => {
    const res = await fetch(`/api/tournaments/${tournamentId}/admins`);
    if (res.ok) setDades(await res.json());
    else setError(await readError(res, "Error en carregar els administradors"));
  }, [tournamentId]);

  useEffect(() => {
    carrega();
  }, [carrega]);

  async function canvia(method: 'POST' | 'DELETE', accountId: string) {
    setLoading(true);
    setError('');
    const res = await fetch(`/api/tournaments/${tournamentId}/admins`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId }),
    });
    if (!res.ok) setError(await readError(res, 'Error en desar'));
    else setTriat('');
    setLoading(false);
    await carrega();
  }

  return (
    <Grup
      titol="Administradors"
      descripcio="Qui pot gestionar aquesta competició. Només es poden afegir comptes amb rol d'administrador."
    >
      {!dades ? (
        <p className="text-sm text-ink-3">Carregant…</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {dades.owner && (
              <li className="flex items-center gap-3 py-2">
                <span className="flex-1 min-w-0">
                  <span className="font-medium text-ink">{dades.owner.displayName}</span>{' '}
                  <span className="text-xs text-ink-3">@{dades.owner.username}</span>
                </span>
                <Badge color="gray">Propietari</Badge>
              </li>
            )}
            {dades.admins.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2">
                <span className="flex-1 min-w-0">
                  <span className="font-medium text-ink">{a.displayName}</span>{' '}
                  <span className="text-xs text-ink-3">@{a.username}</span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-loss hover:bg-loss-tint"
                  disabled={loading}
                  onClick={() => canvia('DELETE', a.id)}
                >
                  {a.id === currentAccountId ? 'Sortir-ne' : 'Treure'}
                </Button>
              </li>
            ))}
          </ul>

          {dades.candidates.length > 0 ? (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Select label="Afegir administrador" value={triat} onChange={(e) => setTriat(e.target.value)}>
                  <option value="">Tria un compte…</option>
                  {dades.candidates.map((c) => (
                    <option key={c.id} value={c.id}>{c.displayName} (@{c.username})</option>
                  ))}
                </Select>
              </div>
              <Button disabled={!triat} loading={loading} onClick={() => canvia('POST', triat)}>
                Afegir
              </Button>
            </div>
          ) : (
            <p className="text-xs text-ink-3">
              No hi ha més comptes d&apos;administrador per afegir. Cal que el superadmin en creï de nous a Usuaris.
            </p>
          )}
        </>
      )}
      {error && <p className="text-sm text-loss">{error}</p>}
    </Grup>
  );
}

interface PlantillaDesada {
  id: string;
  name: string;
  isBuiltin: boolean;
  summary: string;
}

/**
 * Desar el campionat com a plantilla: preguntes, ajustos, fases i les
 * etiquetes que fan servir, sense jugadors ni resultats
 * (docs/eliminatoria-per-posicions.md §4). I les plantilles pròpies, per
 * esborrar les que ja no calen.
 */
function Plantilles({ tournamentId, nom }: { tournamentId: string; nom: string }) {
  const [nomPlantilla, setNomPlantilla] = useState(nom);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [desada, setDesada] = useState('');
  const [plantilles, setPlantilles] = useState<PlantillaDesada[]>([]);
  const [confirmant, setConfirmant] = useState<string | null>(null);

  const carrega = useCallback(async () => {
    const res = await fetch('/api/templates');
    if (res.ok) setPlantilles(((await res.json()) as PlantillaDesada[]).filter((p) => !p.isBuiltin));
  }, []);

  useEffect(() => { carrega(); }, [carrega]);

  async function desa() {
    setLoading(true);
    setError('');
    setDesada('');
    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tournamentId, name: nomPlantilla.trim() }),
    });
    setLoading(false);
    if (!res.ok) {
      setError(await readError(res, 'Error en desar la plantilla'));
      return;
    }
    setDesada(nomPlantilla.trim());
    carrega();
  }

  async function esborra(id: string) {
    setConfirmant(null);
    const res = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
    if (res.ok) carrega();
    else setError(await readError(res, 'Error en esborrar la plantilla'));
  }

  return (
    <Grup
      titol="Plantilla"
      descripcio="Desa la configuració d'aquest campionat per crear-ne d'altres iguals: preguntes, ajustos, fases i les etiquetes que fan servir. No s'hi desen jugadors, resultats ni dates."
    >
      <div className="flex flex-col sm:flex-row sm:items-end gap-2">
        <div className="flex-1">
          <Input label="Nom de la plantilla" value={nomPlantilla} onChange={(e) => setNomPlantilla(e.target.value)} />
        </div>
        <Button onClick={desa} loading={loading} disabled={!nomPlantilla.trim()}>Desa com a plantilla</Button>
      </div>
      {desada && !error && <p className="text-sm text-ink-3">Desada com a «{desada}». La trobaràs en crear un campionat nou.</p>}
      {error && <p className="text-sm text-loss">{error}</p>}
      {plantilles.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink-2">Les teves plantilles</p>
          <ul className="divide-y divide-border border border-border rounded-xl">
            {plantilles.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-ink truncate">{p.name}</span>
                  <span className="block text-xs text-ink-3">{p.summary}</span>
                </span>
                {confirmant === p.id ? (
                  <span className="flex items-center gap-1.5">
                    <span className="text-xs text-loss">Esborrar?</span>
                    <Button size="sm" variant="danger" onClick={() => esborra(p.id)}>Sí</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmant(null)}>No</Button>
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" className="text-loss" onClick={() => setConfirmant(p.id)}>Esborra</Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Grup>
  );
}

/**
 * Còpia de seguretat per a SwissPerfect 98: un ZIP amb els fitxers .trn, .sco
 * i .ini, per si cal continuar el campionat fora de Classificat.
 */
function CopiaSwissPerfect({ tournamentId }: { tournamentId: string }) {
  return (
    <Grup
      titol="Còpia per a SwissPerfect 98"
      descripcio="Baixa el campionat com a fitxers de SwissPerfect 98 (.trn, .sco i .ini en un ZIP), per continuar-lo allà si Classificat falla. Només hi caben partides d'1 contra 1."
    >
      <div>
        <Button onClick={() => { window.location.href = `/api/tournaments/${tournamentId}/export/swissperfect`; }}>
          Baixa per a SwissPerfect
        </Button>
      </div>
    </Grup>
  );
}

/** Tot el campionat en un full de càlcul. L'enllaç també és públic a la classificació. */
function DescarregaXlsx({ tournamentId }: { tournamentId: string }) {
  return (
    <Grup
      titol="Descàrrega en xlsx"
      descripcio="Baixa tot el campionat en un full de càlcul: classificació, jugadors i partides. El mateix botó és públic a la pàgina de classificació, i respecta la visibilitat que hagis triat per als jugadors."
    >
      <div>
        <Button onClick={() => { window.location.href = `/api/tournaments/${tournamentId}/export/xlsx`; }}>
          Baixa en xlsx
        </Button>
      </div>
    </Grup>
  );
}

function ZonaPerill({ tournamentId, nom }: { tournamentId: string; nom: string }) {
  const router = useRouter();
  const [obert, setObert] = useState(false);
  const [confirmacio, setConfirmacio] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function esborra() {
    setLoading(true);
    const res = await fetch(`/api/tournaments/${tournamentId}`, { method: 'DELETE' });
    if (res.ok) {
      router.push('/');
      router.refresh();
    } else {
      setError(await readError(res, 'Error en esborrar la competició'));
      setLoading(false);
    }
  }

  return (
    <Grup titol="Zona de perill">
      {!obert ? (
        <Button variant="secondary" className="text-loss" onClick={() => setObert(true)}>
          Esborrar la competició…
        </Button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-2">
            S&apos;esborraran jugadors, fases, rondes i resultats. No es pot desfer. Escriu <strong>{nom}</strong> per confirmar.
          </p>
          <Input value={confirmacio} onChange={(e) => setConfirmacio(e.target.value)} />
          <div className="flex gap-2">
            <Button variant="danger" disabled={confirmacio !== nom} loading={loading} onClick={esborra}>
              Esborrar definitivament
            </Button>
            <Button variant="ghost" onClick={() => { setObert(false); setConfirmacio(''); }}>Cancel·lar</Button>
          </div>
          {error && <p className="text-sm text-loss">{error}</p>}
        </div>
      )}
    </Grup>
  );
}
