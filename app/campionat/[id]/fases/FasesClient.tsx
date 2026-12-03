'use client';

import { useRef, useState } from 'react';
import { inheritsStandings } from '@/lib/pairing/carry';
import { useRouter } from 'next/navigation';
import { useCanManage } from '@/components/ViewerContext';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import ExplicacioDesempats from '@/components/ExplicacioDesempats';
import EmptyState from '@/components/ui/EmptyState';
import { readError } from '@/lib/http';
import type {
  PhaseConfig, SeedingCriterion, Tag,
  SwissConfig, SwissFideConfig, RoundRobinConfig, KingOfTheHillConfig,
} from '@/lib/pairing/types';
import type { EntryPairExclusion, ScoringConfig, StandingsScopeKey, TagPairExclusion, TeamAggregation } from '@/db/types';
import { DEFAULT_SCORING } from '@/db/types';
import { DEFAULT_SEEDING_CRITERIA } from '@/lib/pairing/types';
import { availableTiebreakers } from '@/lib/pairing/tiebreakers';

interface Fase {
  id: string;
  order: number;
  name: string;
  method: string;
  startRound: number;
  endRound: number;
  tiebreakers: string[];
  participantsPerMatch: number;
  config: PhaseConfig;
  isComplete: boolean;
  standingsLive: boolean;
  scoring: ScoringConfig;
  standingsScope: StandingsScopeKey[];
  teamAggregation: TeamAggregation | null;
}

interface EntrantOption {
  id: string;
  displayName: string;
}

const METODES = [
  { value: 'swiss_fide',       label: 'Sistema suís FIDE (recomanat)' },
  { value: 'swiss',            label: 'Sistema suís (clàssic)' },
  { value: 'round_robin',      label: 'Round Robin' },
  { value: 'king_of_the_hill', label: 'Rei del turó' },
  { value: 'manual',           label: 'Manual / CSV' },
];

/**
 * Els desempats surten del registre, no d'una llista escrita a mà
 * (docs/pla-rols.md §11.3), i es filtren per mida de taula: amb més de dos
 * per partida, els que es basen en els oponents deixen de tenir sentit
 * (§12.10).
 */
function desempatsDisponibles(participantsPerMatch: number) {
  return availableTiebreakers({ participantsPerMatch }).map((def) => ({
    value: def.key,
    label: def.label,
    description: def.description,
  }));
}

const TOTS_ELS_DESEMPATS = desempatsDisponibles(2);

/** Estat del formulari de puntuació i classificacions d'una fase (text, perquè s'hi pugui escriure lliurement). */
interface PuntuacioState {
  positionPoints: string;
  trailingPoints: string;
  byePoints: string;
  forfeitPoints: string;
  scope: StandingsScopeKey[];
  teamRule: TeamAggregation['rule'];
  teamN: string;
}

function puntuacioInicial(
  base?: { scoring: ScoringConfig; standingsScope: StandingsScopeKey[]; teamAggregation: TeamAggregation | null }
): PuntuacioState {
  const scoring = base?.scoring ?? DEFAULT_SCORING;
  return {
    positionPoints: scoring.positionPoints.join(', '),
    trailingPoints: String(scoring.trailingPoints),
    byePoints: String(scoring.byePoints),
    forfeitPoints: String(scoring.forfeitPoints),
    scope: base?.standingsScope ?? ['global'],
    teamRule: base?.teamAggregation?.rule ?? 'sum',
    teamN: String(base?.teamAggregation?.n ?? 3),
  };
}

/** Converteix el formulari al que espera l'API, o un missatge d'error. */
function puntuacioPayload(
  st: PuntuacioState
): { error: string } | { scoring: ScoringConfig; standingsScope: StandingsScopeKey[]; teamAggregation: TeamAggregation } {
  const positionPoints = st.positionPoints.split(',').map((v) => v.trim()).filter(Boolean).map(Number);
  if (positionPoints.length === 0 || positionPoints.some((n) => Number.isNaN(n))) {
    return { error: 'Els punts per posició han de ser nombres separats per comes (p. ex. 1, 0)' };
  }
  const [trailingPoints, byePoints, forfeitPoints] = [st.trailingPoints, st.byePoints, st.forfeitPoints].map(Number);
  if ([trailingPoints, byePoints, forfeitPoints].some((n) => Number.isNaN(n))) {
    return { error: 'Els punts de bye, incompareixença i posicions restants han de ser nombres' };
  }
  const n = parseInt(st.teamN, 10);
  if (st.teamRule === 'top_n' && !(n >= 1)) return { error: 'Indica quants membres compten per equip' };
  return {
    scoring: { positionPoints, trailingPoints, byePoints, forfeitPoints },
    standingsScope: st.scope,
    teamAggregation: st.teamRule === 'top_n' ? { rule: 'top_n', n } : { rule: st.teamRule },
  };
}

/**
 * Puntuació per posició i àmbits de classificació de la fase (docs/pla-rols.md
 * §12.5 i §12.10). Plegat per defecte: és configuració que es toca poc.
 */
function PuntuacioPicker({ value, onChange }: { value: PuntuacioState; onChange: (v: PuntuacioState) => void }) {
  const set = (patch: Partial<PuntuacioState>) => onChange({ ...value, ...patch });
  const equips = value.scope.includes('team');
  return (
    <details className="rounded-xl border border-border p-3 space-y-3">
      <summary className="cursor-pointer text-sm font-medium text-ink">Puntuació i classificacions</summary>
      <div className="space-y-4 pt-3">
        <div className="space-y-3">
          <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide">Puntuació</p>
          <Input
            label="Punts per posició"
            hint="De la 1a posició cap avall, separats per comes. 1v1 clàssic: 1, 0"
            value={value.positionPoints}
            onChange={(e) => set({ positionPoints: e.target.value })}
          />
          <div className="grid grid-cols-3 gap-3">
            <Input label="Posicions restants" type="number" step="any" value={value.trailingPoints}
              onChange={(e) => set({ trailingPoints: e.target.value })} />
            <Input label="Bye" type="number" step="any" value={value.byePoints}
              onChange={(e) => set({ byePoints: e.target.value })} />
            <Input label="Incompareixença" type="number" step="any" value={value.forfeitPoints}
              onChange={(e) => set({ forfeitPoints: e.target.value })} />
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide">Classificació per equips</p>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              className="accent-current text-accent"
              checked={equips}
              onChange={(e) =>
                set({ scope: e.target.checked ? [...value.scope, 'team'] : value.scope.filter((k) => k !== 'team') })
              }
            />
            Publica també la classificació d&apos;equips
          </label>
          {equips && (
            <div className="grid grid-cols-2 gap-3">
              <Select label="Com compten els membres" value={value.teamRule}
                onChange={(e) => set({ teamRule: e.target.value as TeamAggregation['rule'] })}>
                <option value="sum">Suma</option>
                <option value="avg">Mitjana</option>
                <option value="top_n">Els N millors</option>
              </Select>
              {value.teamRule === 'top_n' && (
                <Input label="Membres que compten" type="number" min={1} value={value.teamN}
                  onChange={(e) => set({ teamN: e.target.value })} />
              )}
            </div>
          )}
        </div>
      </div>
    </details>
  );
}

/** Si la classificació de la fase compta també les rondes obertes o només les tancades. */
/** Només té sentit quan la fase aparella per etiqueta. */
function ApilaPerEtiqueta({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 cursor-pointer">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-current text-accent" />
      <span>
        <span className="block text-sm font-medium text-ink">Separar la classificació per etiqueta</span>
        <span className="block text-xs text-ink-3">
          Si no es marca, els aparellaments són per etiqueta però la classificació és una sola llista.
        </span>
      </span>
    </label>
  );
}

function ModeClassificacio({ value, onChange }: { value: boolean; onChange: (live: boolean) => void }) {
  return (
    <div>
      <label className="block text-sm font-medium text-ink mb-1.5">Classificació</label>
      <div className="flex gap-2">
        {[
          { live: false, label: 'Només rondes tancades' },
          { live: true, label: 'En temps real' },
        ].map((o) => (
          <button
            key={String(o.live)}
            type="button"
            onClick={() => onChange(o.live)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              value === o.live ? 'bg-accent text-surface' : 'bg-surface-2 text-ink-2 hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-3 mt-1.5">
        En temps real, els resultats de la ronda oberta ja compten a la classificació pública.
      </p>
    </div>
  );
}

/** Treu files incompletes o amb el mateix jugador/etiqueta a banda i banda abans d'enviar. */
function cleanEntryExclusions(rules: EntryPairExclusion[]): EntryPairExclusion[] {
  return rules.filter(r => r.entryIds[0] && r.entryIds[1] && r.entryIds[0] !== r.entryIds[1]);
}
function cleanTagExclusions(rules: TagPairExclusion[]): TagPairExclusion[] {
  return rules.filter(r => r.tagIds[0] && r.tagIds[1] && r.tagIds[0] !== r.tagIds[1]);
}

/**
 * Tria i ordre de desempats, amb arrossegament.
 *
 * El drag-and-drop natiu d'HTML5 no funciona al mòbil (sense events táctils),
 * així que es fa a mà amb Pointer Events — el mateix API serveix per a ratolí
 * i dit. Els botons ▲▼ es mantenen al costat per precisió i accessibilitat.
 */
function DesempatsPicker({
  participantsPerMatch,
  value,
  onChange,
}: {
  participantsPerMatch: number;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const disponibles = desempatsDisponibles(participantsPerMatch);
  const labelOf = (v: string) => disponibles.find(d => d.value === v)?.label ?? v;
  const noSeleccionats = disponibles.filter(d => !value.includes(d.value));

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  function handlePointerMove(e: React.PointerEvent) {
    if (dragIndex === null) return;
    for (const [idx, el] of itemRefs.current) {
      const rect = el.getBoundingClientRect();
      if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
        setOverIndex(idx);
        return;
      }
    }
  }

  function handlePointerUp() {
    if (dragIndex !== null && overIndex !== null && dragIndex !== overIndex) {
      const next = [...value];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(overIndex, 0, moved);
      onChange(next);
    }
    setDragIndex(null);
    setOverIndex(null);
  }

  function move(v: string, dir: -1 | 1) {
    const i = value.indexOf(v);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  function remove(v: string) {
    onChange(value.filter(x => x !== v));
  }

  function add(v: string) {
    onChange([...value, v]);
  }

  return (
    <div>
      <p className="text-sm font-medium text-ink-2 mb-2">
        Ordre de desempats
        <span className="font-normal text-ink-3 ml-2">Arrossega per reordenar</span>
      </p>
      <div className="mb-2">
        <ExplicacioDesempats desempats={disponibles.map((d) => ({ key: d.value, label: d.label, description: d.description }))} />
      </div>

      {value.length === 0 ? (
        <p className="text-xs text-ink-3 mb-2">Cap desempat triat — només es desempatarà per punts.</p>
      ) : (
        <div className="space-y-1 mb-2">
          {value.map((v, i) => (
            <div
              key={v}
              ref={el => { if (el) itemRefs.current.set(i, el); else itemRefs.current.delete(i); }}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-2 bg-accent-tint border transition-colors ${
                dragIndex === i ? 'opacity-50' : overIndex === i && dragIndex !== null ? 'border-accent-ink' : 'border-accent'
              }`}
            >
              <button
                type="button"
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDragIndex(i); }}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="touch-none cursor-grab active:cursor-grabbing text-accent-ink p-1.5 -ml-1 flex-shrink-0"
                aria-label="Arrossega per reordenar"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="8" cy="6" r="1.6" /><circle cx="16" cy="6" r="1.6" />
                  <circle cx="8" cy="12" r="1.6" /><circle cx="16" cy="12" r="1.6" />
                  <circle cx="8" cy="18" r="1.6" /><circle cx="16" cy="18" r="1.6" />
                </svg>
              </button>
              <span className="w-4 text-xs font-mono text-accent-ink flex-shrink-0">{i + 1}.</span>
              <span className="text-sm flex-1 text-accent-ink font-medium truncate">{labelOf(v)}</span>
              <div className="flex gap-0.5 flex-shrink-0">
                <button type="button" onClick={() => move(v, -1)}
                  className="p-1 text-accent-ink disabled:opacity-30" disabled={i === 0} aria-label="Puja">▲</button>
                <button type="button" onClick={() => move(v, 1)}
                  className="p-1 text-accent-ink disabled:opacity-30" disabled={i === value.length - 1} aria-label="Baixa">▼</button>
              </div>
              <button type="button" onClick={() => remove(v)}
                className="p-1 text-accent-ink hover:text-loss flex-shrink-0" aria-label="Treu">✕</button>
            </div>
          ))}
        </div>
      )}

      {noSeleccionats.length > 0 && (
        <div>
          {value.length > 0 && <p className="text-xs text-ink-3 mb-1">Afegeix-ne:</p>}
          <div className="flex flex-wrap gap-1.5">
            {noSeleccionats.map(d => (
              <button
                key={d.value}
                type="button"
                onClick={() => add(d.value)}
                className="px-2.5 py-1.5 rounded-lg border border-border text-xs text-ink-2 hover:border-ink-3 hover:bg-surface-2 transition-colors cursor-pointer"
              >
                + {d.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const METHOD_BADGES: Record<string, { label: string; color: 'blue' | 'green' | 'purple' | 'gray' }> = {
  swiss_fide:       { label: 'Suís FIDE',   color: 'blue' },
  swiss:            { label: 'Suís',        color: 'blue' },
  round_robin:      { label: 'Round Robin', color: 'green' },
  king_of_the_hill: { label: 'Rei del turó', color: 'purple' },
  manual:           { label: 'Manual',      color: 'gray' },
};

export default function FasesClient({
  tournamentId,
  fases,
  tags,
  entrants,
  eliminatoriaPerPosicions = false,
}: {
  tournamentId: string;
  fases: Fase[];
  tags: Tag[];
  entrants: EntrantOption[];
  /** El campionat es va crear amb la plantilla d'eliminatòria per posicions. */
  eliminatoriaPerPosicions?: boolean;
}) {
  const router = useRouter();
  const canManage = useCanManage();
  const [mostrarForm, setMostrarForm] = useState(false);
  const [errorOrdre, setErrorOrdre] = useState('');

  async function mou(index: number, delta: -1 | 1) {
    const ids = fases.map((f) => f.id);
    const destí = index + delta;
    if (destí < 0 || destí >= ids.length) return;
    [ids[index], ids[destí]] = [ids[destí], ids[index]];
    setErrorOrdre('');
    const res = await fetch(`/api/tournaments/${tournamentId}/phases/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: ids }),
    });
    if (res.ok) router.refresh();
    else setErrorOrdre(await readError(res, "Error en canviar l'ordre"));
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <p className="text-sm text-ink-3 flex-1">
          Defineix les fases del campionat. Cada fase cobreix un rang de rondes amb el seu sistema d&apos;aparellament.
        </p>
        {canManage && !mostrarForm && (
          <Button size="sm" onClick={() => setMostrarForm(true)}>+ Nova fase</Button>
        )}
      </div>

      {canManage && (
        <Modal open={mostrarForm} onClose={() => setMostrarForm(false)} title="Nova fase" maxWidth="2xl">
          <NovaFaseForm
            tournamentId={tournamentId}
            fases={fases}
            tags={tags}
            entrants={entrants}
            onDone={() => { setMostrarForm(false); router.refresh(); }}
            onCancel={() => setMostrarForm(false)}
          />
        </Modal>
      )}

      {fases.length === 0 && !mostrarForm ? (
        <div className="space-y-4">
          {canManage && eliminatoriaPerPosicions && (
            <GeneradorEliminatoria tournamentId={tournamentId} jugadors={entrants.length} onDone={() => router.refresh()} />
          )}
          <EmptyState
            title="Sense fases"
            description="Afegeix fases per definir com es generaran els aparellaments. Exemple: rondes 1–20 Round Robin per grups, rondes 21–28 Sistema Suís."
            action={canManage ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setMostrarForm(true)}>+ Nova fase</Button>
                {!eliminatoriaPerPosicions && (
                  <GeneradorEliminatoria tournamentId={tournamentId} jugadors={entrants.length} onDone={() => router.refresh()} compacte />
                )}
              </div>
            ) : undefined}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {errorOrdre && <p className="text-sm text-loss">{errorOrdre}</p>}
          {fases.map((fase, i) => (
            <FaseCard
              key={fase.id}
              onMou={fases.length > 1 ? (delta) => mou(i, delta) : undefined}
              esPrimera={i === 0}
              esUltima={i === fases.length - 1}
              fase={fase}
              tags={tags}
              entrants={entrants}
              tournamentId={tournamentId}
              fases={fases}
              onRefresh={() => router.refresh()}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Targeta de fase ──────────────────────────────────────────────────────────

function FaseCard({
  fase, tags, entrants, tournamentId, fases, onRefresh, onMou, esPrimera = false, esUltima = false,
}: {
  onMou?: (delta: -1 | 1) => void;
  esPrimera?: boolean;
  esUltima?: boolean;
  fase: Fase;
  tags: Tag[];
  entrants: EntrantOption[];
  tournamentId: string;
  fases: Fase[];
  onRefresh: () => void;
}) {
  const canManage = useCanManage();
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const badge = METHOD_BADGES[fase.method] ?? { label: fase.method, color: 'gray' as const };
  const tagMap = new Map(tags.map(t => [t.id, t.name]));
  const configInfo = describeConfig(fase.config, tagMap);

  async function handleDelete() {
    setDeleting(true);
    setDeleteError('');
    const res = await fetch(`/api/tournaments/${tournamentId}/phases/${fase.id}`, { method: 'DELETE' });
    if (res.ok) {
      onRefresh();
    } else {
      setDeleteError(await readError(res, 'Error en esborrar la fase'));
      setDeleting(false);
    }
  }

  if (mode === 'edit') {
    return (
      <div className="bg-surface border border-accent rounded-xl p-4">
        <p className="text-sm font-semibold text-ink-2 mb-4">Editar fase: {fase.name}</p>
        <EditarFaseForm
          tournamentId={tournamentId}
          fase={fase}
          fases={fases.filter(f => f.id !== fase.id)}
          tags={tags}
          entrants={entrants}
          onDone={() => { setMode('view'); onRefresh(); }}
          onCancel={() => setMode('view')}
        />
      </div>
    );
  }

  if (mode === 'delete') {
    return (
      <div className="bg-surface border border-loss rounded-xl p-4 space-y-3">
        <p className="text-sm text-ink-2">
          Segur que vols esborrar la fase <strong>{fase.name}</strong>?
          S&apos;esborraran totes les rondes i aparellaments associats sense resultats.
        </p>
        {deleteError && <p className="text-sm text-loss">{deleteError}</p>}
        <div className="flex gap-2">
          <Button variant="danger" size="sm" loading={deleting} onClick={handleDelete}>Esborrar</Button>
          <Button variant="ghost" size="sm" onClick={() => { setMode('view'); setDeleteError(''); }}>Cancel·lar</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-surface border border-border rounded-xl overflow-hidden">
      <div className="p-4 flex items-start gap-3">
        <div className="flex-shrink-0 w-9 h-9 rounded-full bg-surface-2 flex items-center justify-center font-bold text-ink-2 text-sm">
          {fase.order}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-ink">{fase.name}</h3>
            <Badge color={badge.color}>{badge.label}</Badge>
            {fase.isComplete && <Badge color="gray">Completada</Badge>}
          </div>
          <p className="text-sm text-ink-3 mt-1">
            Rondes {fase.startRound}–{fase.endRound}
            {' · '}
            {fase.endRound - fase.startRound + 1} {fase.endRound - fase.startRound + 1 !== 1 ? 'rondes' : 'ronda'}
          </p>
          {configInfo && <p className="text-xs text-ink-3 mt-1">{configInfo}</p>}
          <p className="text-xs text-ink-3 mt-1">
            Classificació: {fase.standingsLive ? 'en temps real' : 'només rondes tancades'}
          </p>
          {fase.tiebreakers.length > 0 && (
            <p className="text-xs text-ink-3 mt-1 leading-relaxed">
              Desempats: {fase.tiebreakers.map(t =>
                TOTS_ELS_DESEMPATS.find(d => d.value === t)?.label ?? t
              ).join(' → ')}
            </p>
          )}
        </div>
      </div>
      {canManage && fase.config.method === 'round_robin' && fase.config.splitGroups && !fase.isComplete && (
        <TancarEliminatoria tournamentId={tournamentId} fase={fase} onDone={onRefresh} />
      )}
      {canManage && (
        <div className="border-t border-border px-3 py-2 flex gap-1">
          {onMou && (
            <>
              <Button size="sm" variant="ghost" onClick={() => onMou(-1)} disabled={esPrimera} aria-label="Puja la fase">▲</Button>
              <Button size="sm" variant="ghost" onClick={() => onMou(1)} disabled={esUltima} aria-label="Baixa la fase">▼</Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setMode('edit')}>Editar</Button>
          <Button size="sm" variant="ghost" onClick={() => setMode('delete')}
            className="text-loss hover:bg-loss-tint">Esborrar</Button>
        </div>
      )}
    </div>
  );
}

/**
 * Crea d'un cop totes les fases d'una eliminatòria per posicions a partir
 * dels jugadors actius (docs/eliminatoria-per-posicions.md): una fase de
 * sorteig amb anada i tornada per cada partició, fins a les posicions finals.
 */
function GeneradorEliminatoria({
  tournamentId, jugadors, onDone, compacte = false,
}: {
  tournamentId: string;
  jugadors: number;
  onDone: () => void;
  compacte?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fases = jugadors >= 2 && (jugadors & (jugadors - 1)) === 0 ? Math.log2(jugadors) : null;

  async function genera() {
    setLoading(true);
    setError('');
    const res = await fetch(`/api/tournaments/${tournamentId}/phases/generate`, { method: 'POST' });
    setLoading(false);
    if (res.ok) onDone();
    else setError(await readError(res, 'Error en crear les fases'));
  }

  if (compacte) {
    return (
      <span className="flex flex-col items-center gap-1">
        <Button variant="secondary" onClick={genera} loading={loading} disabled={fases === null}
          title={fases === null ? 'Calen 2, 4, 8, 16, 32… jugadors actius' : undefined}>
          Eliminatòria per posicions
        </Button>
        {error && <span className="text-xs text-loss">{error}</span>}
      </span>
    );
  }

  return (
    <div className="bg-win-tint rounded-xl p-4 space-y-2">
      <p className="text-sm font-semibold text-ink">Eliminatòria per posicions</p>
      <p className="text-sm text-ink-2">
        Quan hi hagi tots els jugadors, crea les fases d&apos;un cop: un sorteig amb anada i tornada per fase, partint
        els grups per la meitat fins a la classificació final.{' '}
        {fases !== null
          ? `Amb ${jugadors} jugadors actius, ${fases} fase${fases !== 1 ? 's' : ''} i ${fases * 2} rondes.`
          : `Hi ha ${jugadors} jugadors actius: en calen 2, 4, 8, 16, 32…`}
      </p>
      <Button onClick={genera} loading={loading} disabled={fases === null}>Crea les fases</Button>
      {error && <p className="text-sm text-loss">{error}</p>}
    </div>
  );
}

interface EmpatPendent {
  key: string;
  entries: { id: string; name: string; total: number }[];
}

/**
 * Tanca una eliminatòria per posicions (docs/eliminatoria-per-posicions.md
 * §4.5). Si alguna eliminatòria empata en tot, demana a l'admin qui passa i
 * torna a enviar-ho amb la decisió.
 */
function TancarEliminatoria({ tournamentId, fase, onDone }: { tournamentId: string; fase: Fase; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [empats, setEmpats] = useState<EmpatPendent[]>([]);
  const [decisions, setDecisions] = useState<Record<string, string>>({});

  async function tanca() {
    setLoading(true);
    setError('');
    const res = await fetch(`/api/tournaments/${tournamentId}/phases/${fase.id}/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisions }),
    });
    setLoading(false);
    if (res.ok) {
      setEmpats([]);
      onDone();
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (Array.isArray(data.unresolvedTies)) {
      setEmpats(data.unresolvedTies);
      return;
    }
    setError(data.error ?? "Error en tancar l'eliminatòria");
  }

  const totsDecidits = empats.every((e) => decisions[e.key]);

  return (
    <div className="border-t border-border px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" loading={loading} onClick={tanca}>
          Tanca l&apos;eliminatòria i parteix els grups
        </Button>
        <span className="text-xs text-ink-3">Cal que totes les partides de la fase tinguin resultat.</span>
      </div>
      {error && <p className="text-sm text-loss">{error}</p>}

      <Modal open={empats.length > 0} onClose={() => setEmpats([])} title="Eliminatòries empatades">
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            Aquestes eliminatòries han empatat en punts, en mitjana de punts a favor i en bingos. Tria qui passa a la
            meitat de dalt.
          </p>
          {empats.map((empat) => (
            <fieldset key={empat.key} className="space-y-1.5">
              {empat.entries.map((e) => (
                <label key={e.id} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                  <input
                    type="radio"
                    name={empat.key}
                    checked={decisions[empat.key] === e.id}
                    onChange={() => setDecisions({ ...decisions, [empat.key]: e.id })}
                    className="accent-accent"
                  />
                  {e.name} <span className="text-ink-3 tabular-nums">({e.total} punts)</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="flex gap-2">
            <Button onClick={tanca} loading={loading} disabled={!totsDecidits}>
              Confirma i tanca
            </Button>
            <Button variant="ghost" onClick={() => setEmpats([])}>Cancel·lar</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function describeConfig(config: PhaseConfig, tagMap: Map<string, string>): string {
  const noms = (ids: string[]) => ids.map(id => tagMap.get(id) ?? '?').join(', ');

  if (config.method === 'round_robin' && config.randomDraw) {
    const voltes = config.doubleRound ? ' · anada i tornada' : '';
    const partir = config.splitGroups ? ' · eliminatòria per posicions' : '';
    return config.scope === 'intra_tag'
      ? `Sorteig per etiqueta (${noms(config.tagIds)})${voltes}${partir}`
      : `Sorteig global${voltes}${partir}`;
  }
  if (config.method === 'round_robin') {
    const doble = config.doubleRound ? (config.consecutiveLegs ? ' (anada i tornada)' : ' (doble volta)') : '';
    if (config.scope === 'intra_tag') return `Round Robin intra-etiqueta${doble} (${noms(config.tagIds)})`;
    if (config.scope === 'inter_tag') return `Round Robin interetiquetes${doble} (${noms(config.tagIds)})`;
    return `Round Robin global${doble}`;
  }
  if (config.method === 'swiss_fide') {
    const base = config.scope === 'intra_tag' ? `FIDE Dutch per etiqueta (${noms(config.tagIds)})` : 'FIDE Dutch global';
    return inheritsStandings(config)
      ? `${base} · Hereta classificació de fases anteriors`
      : `${base} · Classificació independent`;
  }
  if (config.method === 'swiss') {
    const base = config.scope === 'intra_tag' ? `Suís per etiqueta (${noms(config.tagIds)})` : 'Suís global';
    return inheritsStandings(config)
      ? `${base} · Hereta classificació de fases anteriors`
      : `${base} · Classificació independent`;
  }
  if (config.method === 'king_of_the_hill') {
    const top = config.topN ? `Top ${config.topN}` : 'Tots';
    const base = config.scope === 'intra_tag' ? `${top} per etiqueta (${noms(config.tagIds)})` : top;
    return `${base} · ${inheritsStandings(config) ? 'Hereta classificació' : 'Classificació independent'}`;
  }
  return '';
}

// ─── Formulari editar fase ────────────────────────────────────────────────────

function EditarFaseForm({
  tournamentId,
  fase,
  fases,
  tags,
  entrants,
  onDone,
  onCancel,
}: {
  tournamentId: string;
  fase: Fase;
  fases: Fase[];
  tags: Tag[];
  entrants: EntrantOption[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [nom, setNom] = useState(fase.name);
  const [startRound, setStartRound] = useState(fase.startRound.toString());
  const [endRound, setEndRound] = useState(fase.endRound.toString());
  const [desempats, setDesempats] = useState<string[]>(fase.tiebreakers);
  const [standingsLive, setStandingsLive] = useState(fase.standingsLive ?? false);
  const [puntuacio, setPuntuacio] = useState(() => puntuacioInicial(fase));
  const [participantsPerMatch, setParticipantsPerMatch] = useState(fase.participantsPerMatch ?? 2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const swissConfig = fase.method === 'swiss' ? (fase.config as SwissConfig) : null;
  const [swissAvoidRematches, setSwissAvoidRematches] = useState(swissConfig?.avoidRematches ?? true);
  const [swissCarry, setSwissCarry] = useState<boolean>(swissConfig ? inheritsStandings(swissConfig) : false);
  const [swissSeedingCriteria, setSwissSeedingCriteria] = useState<SeedingCriterion[]>(
    swissConfig?.seedingCriteria?.length ? swissConfig.seedingCriteria : [...DEFAULT_SEEDING_CRITERIA]
  );
  const [swissScope, setSwissScope] = useState<'all' | 'intra_tag'>(swissConfig?.scope ?? 'all');
  const [swissTagIds, setSwissTagIds] = useState<string[]>(swissConfig?.tagIds ?? []);
  const [swissExclusions, setSwissExclusions] = useState<EntryPairExclusion[]>(swissConfig?.entryExclusions ?? []);

  const swissFideConfig = fase.method === 'swiss_fide' ? (fase.config as SwissFideConfig) : null;
  const [swissFideScope, setSwissFideScope] = useState<'all' | 'intra_tag'>(swissFideConfig?.scope ?? 'all');
  const [swissFideTagIds, setSwissFideTagIds] = useState<string[]>(swissFideConfig?.tagIds ?? []);
  const [swissFideCarry, setSwissFideCarry] = useState<boolean>(swissFideConfig ? inheritsStandings(swissFideConfig) : false);
  const [swissFideExpectedRounds, setSwissFideExpectedRounds] = useState(
    swissFideConfig?.expectedRounds?.toString() ?? ''
  );
  const [swissFideExclusions, setSwissFideExclusions] = useState<EntryPairExclusion[]>(
    swissFideConfig?.entryExclusions ?? []
  );

  const rrConfig = fase.method === 'round_robin' ? (fase.config as RoundRobinConfig) : null;
  const [rrScope, setRrScope] = useState<'all' | 'intra_tag' | 'inter_tag'>(rrConfig?.scope ?? 'all');
  const [rrTagIds, setRrTagIds] = useState<string[]>(rrConfig?.tagIds ?? []);
  const [rrDoble, setRrDoble] = useState(rrConfig?.doubleRound ?? false);
  const [rrSorteig, setRrSorteig] = useState(rrConfig?.randomDraw ?? false);
  const [rrPartir, setRrPartir] = useState(rrConfig?.splitGroups ?? false);
  // Les fases antigues a doble volta la juguen al final; les noves, seguida.
  const rrSeguides = rrConfig?.doubleRound ? !!rrConfig.consecutiveLegs : true;
  const [rrTagExclusions, setRrTagExclusions] = useState<TagPairExclusion[]>(rrConfig?.tagExclusions ?? []);

  const kothConfig = fase.method === 'king_of_the_hill' ? (fase.config as KingOfTheHillConfig) : null;
  const [kothTopN, setKothTopN] = useState(kothConfig?.topN?.toString() ?? '');
  const [kothScope, setKothScope] = useState<'all' | 'intra_tag'>(kothConfig?.scope ?? 'all');
  const [kothTagIds, setKothTagIds] = useState<string[]>(kothConfig?.tagIds ?? []);
  const [kothCarry, setKothCarry] = useState<boolean>(kothConfig ? inheritsStandings(kothConfig) : true);
  const [kothExclusions, setKothExclusions] = useState<EntryPairExclusion[]>(kothConfig?.entryExclusions ?? []);

  const [apila, setApila] = useState<boolean>(
    (fase.config as { stackStandings?: boolean }).stackStandings ?? true
  );
  const scopeActual =
    fase.method === 'swiss_fide' ? swissFideScope
    : fase.method === 'swiss' ? swissScope
    : fase.method === 'round_robin' ? rrScope
    : fase.method === 'king_of_the_hill' ? kothScope
    : 'all';

  function buildConfig(): PhaseConfig {
    const base = buildConfigBase();
    return base.method === 'manual' ? base : ({ ...base, stackStandings: apila } as PhaseConfig);
  }

  function buildConfigBase(): PhaseConfig {
    if (fase.method === 'swiss_fide') {
      return {
        method: 'swiss_fide',
        scope: swissFideScope,
        tagIds: swissFideScope === 'all' ? [] : swissFideTagIds,
        carryStandingsFromPhaseIds: [],
        inheritStandings: swissFideCarry,
        expectedRounds: swissFideExpectedRounds ? parseInt(swissFideExpectedRounds) : undefined,
        entryExclusions: cleanEntryExclusions(swissFideExclusions),
      };
    }
    if (fase.method === 'swiss') {
      return {
        method: 'swiss',
        avoidRematches: swissAvoidRematches,
        byeHandling: swissConfig?.byeHandling ?? 'lowest_ranked',
        scoreGroupWindowSize: swissConfig?.scoreGroupWindowSize ?? 2,
        carryStandingsFromPhaseIds: [],
        inheritStandings: swissCarry,
        seedingCriteria: swissSeedingCriteria,
        scope: swissScope,
        tagIds: swissScope === 'all' ? [] : swissTagIds,
        entryExclusions: cleanEntryExclusions(swissExclusions),
      };
    }
    if (fase.method === 'round_robin') {
      return {
        method: 'round_robin',
        scope: rrScope,
        tagIds: rrScope === 'all' ? [] : rrTagIds,
        doubleRound: rrDoble,
        tagExclusions: rrScope === 'inter_tag' ? cleanTagExclusions(rrTagExclusions) : [],
        randomDraw: rrSorteig && rrScope !== 'inter_tag',
        splitGroups: rrSorteig && rrPartir && rrScope !== 'inter_tag',
        ...(rrDoble && rrSeguides ? { consecutiveLegs: true } : {}),
        ...(rrConfig?.resultTagIds ? { resultTagIds: rrConfig.resultTagIds } : {}),
      };
    }
    if (fase.method === 'king_of_the_hill') {
      return {
        method: 'king_of_the_hill',
        topN: kothTopN ? parseInt(kothTopN) : null,
        carryStandingsFromPhaseIds: [],
        inheritStandings: kothCarry,
        scope: kothScope,
        tagIds: kothScope === 'all' ? [] : kothTagIds,
        entryExclusions: cleanEntryExclusions(kothExclusions),
      };
    }
    return { method: 'manual', allowCsvImport: true };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!nom.trim() || !startRound || !endRound) {
      setError('Cal nom, ronda inicial i ronda final');
      return;
    }
    const pp = puntuacioPayload(puntuacio);
    if ('error' in pp) {
      setError(pp.error);
      return;
    }
    setLoading(true);
    const res = await fetch(`/api/tournaments/${tournamentId}/phases/${fase.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: nom.trim(),
        startRound: parseInt(startRound),
        endRound: parseInt(endRound),
        tiebreakers: desempats,
        standingsLive,
        scoring: pp.scoring,
        standingsScope: pp.standingsScope,
        teamAggregation: pp.teamAggregation,
        participantsPerMatch,
        config: buildConfig(),
      }),
    });
    if (res.ok) {
      onDone();
    } else {
      setError(await readError(res, 'Error en guardar la fase'));
      setLoading(false);
    }
  }

  const methodLabel = METODES.find(m => m.value === fase.method)?.label ?? fase.method;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-1">
          <Input
            label="Nom de la fase"
            value={nom}
            onChange={e => setNom(e.target.value)}
            required
          />
        </div>
        <div>
          <p className="text-sm font-medium text-ink-2 mb-1">Mètode</p>
          <p className="text-sm text-ink-3 bg-surface-2 border border-border rounded-lg px-3 py-2">{methodLabel}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Input
            label="Ronda inicial"
            type="number"
            min={1}
            value={startRound}
            onChange={e => setStartRound(e.target.value)}
          />
          <Input
            label="Ronda final"
            type="number"
            min={startRound || 1}
            value={endRound}
            onChange={e => setEndRound(e.target.value)}
          />
        </div>
        {/*
          Mida de taula: amb més de dos, el suís i el rei del turó deixen de
          ser aplicables i els desempats basats en oponents desapareixen de la
          llista (docs/pla-rols.md §13.1 #8 i §12.10).
        */}
        <Input
          label="Jugadors per partida"
          type="number"
          min={2}
          max={8}
          value={participantsPerMatch.toString()}
          onChange={e => setParticipantsPerMatch(Math.max(2, parseInt(e.target.value) || 2))}
          hint={participantsPerMatch > 2 ? 'Només round robin i manual' : undefined}
        />
      </div>

      {fase.method === 'swiss_fide' && (
        <ConfigSwissFide
          scope={swissFideScope}
          setScope={setSwissFideScope}
          tagIds={swissFideTagIds}
          setTagIds={setSwissFideTagIds}
          carry={swissFideCarry}
          setCarry={setSwissFideCarry}
          expectedRounds={swissFideExpectedRounds}
          setExpectedRounds={setSwissFideExpectedRounds}
          fases={fases}
          tags={tags}
          entrants={entrants}
          exclusions={swissFideExclusions}
          setExclusions={setSwissFideExclusions}
        />
      )}
      {fase.method === 'swiss' && (
        <ConfigSwiss
          avoidRematches={swissAvoidRematches}
          setAvoidRematches={setSwissAvoidRematches}
          carry={swissCarry}
          setCarry={setSwissCarry}
          seedingCriteria={swissSeedingCriteria}
          setSeedingCriteria={setSwissSeedingCriteria}
          scope={swissScope}
          setScope={setSwissScope}
          tagIds={swissTagIds}
          setTagIds={setSwissTagIds}
          fases={fases}
          tags={tags}
          entrants={entrants}
          exclusions={swissExclusions}
          setExclusions={setSwissExclusions}
        />
      )}
      {fase.method === 'round_robin' && (
        <ConfigRoundRobin
          scope={rrScope}
          setScope={setRrScope}
          tagIds={rrTagIds}
          setTagIds={setRrTagIds}
          doble={rrDoble}
          setDoble={setRrDoble}
          sorteig={rrSorteig}
          setSorteig={setRrSorteig}
          partir={rrPartir}
          setPartir={setRrPartir}
          seguides={rrSeguides}
          tags={tags}
          tagExclusions={rrTagExclusions}
          setTagExclusions={setRrTagExclusions}
        />
      )}
      {fase.method === 'king_of_the_hill' && (
        <ConfigKotH
          topN={kothTopN}
          setTopN={setKothTopN}
          scope={kothScope}
          setScope={setKothScope}
          tagIds={kothTagIds}
          setTagIds={setKothTagIds}
          carry={kothCarry}
          setCarry={setKothCarry}
          fases={fases}
          tags={tags}
          entrants={entrants}
          exclusions={kothExclusions}
          setExclusions={setKothExclusions}
        />
      )}

      <DesempatsPicker participantsPerMatch={participantsPerMatch} value={desempats} onChange={setDesempats} />

      <ModeClassificacio value={standingsLive} onChange={setStandingsLive} />
      {scopeActual !== 'all' && <ApilaPerEtiqueta value={apila} onChange={setApila} />}

      <PuntuacioPicker value={puntuacio} onChange={setPuntuacio} />

      {error && <p className="text-sm text-loss">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" loading={loading}>Guardar canvis</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel·lar</Button>
      </div>
    </form>
  );
}

// ─── Formulari nova fase ──────────────────────────────────────────────────────

function NovaFaseForm({
  tournamentId,
  fases,
  tags,
  entrants,
  onDone,
  onCancel,
}: {
  tournamentId: string;
  fases: Fase[];
  tags: Tag[];
  entrants: EntrantOption[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [nom, setNom] = useState('');
  const [metode, setMetode] = useState<string>('swiss_fide');
  const [startRound, setStartRound] = useState('');
  const [endRound, setEndRound] = useState('');
  const [desempats, setDesempats] = useState<string[]>(['median_buchholz_half', 'buchholz_half', 'spread']);
  const [standingsLive, setStandingsLive] = useState(false);
  const [puntuacio, setPuntuacio] = useState(() => puntuacioInicial(fases[fases.length - 1]));
  const [participantsPerMatch, setParticipantsPerMatch] = useState(2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [rrScope, setRrScope] = useState<'all' | 'intra_tag' | 'inter_tag'>('all');
  const [rrTagIds, setRrTagIds] = useState<string[]>([]);
  const [rrDoble, setRrDoble] = useState(false);
  const [rrSorteig, setRrSorteig] = useState(false);
  const [rrPartir, setRrPartir] = useState(false);
  const [rrTagExclusions, setRrTagExclusions] = useState<TagPairExclusion[]>([]);
  const [swissAvoidRematches, setSwissAvoidRematches] = useState(true);
  const [swissCarry, setSwissCarry] = useState(false);
  const [swissSeedingCriteria, setSwissSeedingCriteria] = useState<SeedingCriterion[]>([...DEFAULT_SEEDING_CRITERIA]);
  const [swissScope, setSwissScope] = useState<'all' | 'intra_tag'>('all');
  const [swissTagIds, setSwissTagIds] = useState<string[]>([]);
  const [swissExclusions, setSwissExclusions] = useState<EntryPairExclusion[]>([]);
  const [swissFideScope, setSwissFideScope] = useState<'all' | 'intra_tag'>('all');
  const [swissFideTagIds, setSwissFideTagIds] = useState<string[]>([]);
  const [swissFideCarry, setSwissFideCarry] = useState(false);
  const [swissFideExpectedRounds, setSwissFideExpectedRounds] = useState('');
  const [swissFideExclusions, setSwissFideExclusions] = useState<EntryPairExclusion[]>([]);
  const [kothTopN, setKothTopN] = useState('');
  const [kothScope, setKothScope] = useState<'all' | 'intra_tag'>('all');
  const [kothTagIds, setKothTagIds] = useState<string[]>([]);
  const [kothCarry, setKothCarry] = useState(true);
  const [kothExclusions, setKothExclusions] = useState<EntryPairExclusion[]>([]);

  const nextStart = fases.length > 0
    ? Math.max(...fases.map(f => f.endRound)) + 1
    : 1;

  const [apila, setApila] = useState(false);
  const scopeActual =
    metode === 'swiss_fide' ? swissFideScope
    : metode === 'swiss' ? swissScope
    : metode === 'round_robin' ? rrScope
    : metode === 'king_of_the_hill' ? kothScope
    : 'all';

  function buildConfig(): PhaseConfig {
    const base = buildConfigBase();
    return base.method === 'manual' ? base : ({ ...base, stackStandings: apila } as PhaseConfig);
  }

  function buildConfigBase(): PhaseConfig {
    if (metode === 'swiss_fide') {
      return {
        method: 'swiss_fide',
        scope: swissFideScope,
        tagIds: swissFideScope === 'all' ? [] : swissFideTagIds,
        carryStandingsFromPhaseIds: [],
        inheritStandings: swissFideCarry,
        expectedRounds: swissFideExpectedRounds ? parseInt(swissFideExpectedRounds) : undefined,
        entryExclusions: cleanEntryExclusions(swissFideExclusions),
      };
    }
    if (metode === 'swiss') {
      return {
        method: 'swiss',
        avoidRematches: swissAvoidRematches,
        byeHandling: 'lowest_ranked',
        scoreGroupWindowSize: 2,
        carryStandingsFromPhaseIds: [],
        inheritStandings: swissCarry,
        seedingCriteria: swissSeedingCriteria,
        scope: swissScope,
        tagIds: swissScope === 'all' ? [] : swissTagIds,
        entryExclusions: cleanEntryExclusions(swissExclusions),
      };
    }
    if (metode === 'round_robin') {
      return {
        method: 'round_robin',
        scope: rrScope,
        tagIds: rrScope === 'all' ? [] : rrTagIds,
        doubleRound: rrDoble,
        tagExclusions: rrScope === 'inter_tag' ? cleanTagExclusions(rrTagExclusions) : [],
        randomDraw: rrSorteig && rrScope !== 'inter_tag',
        splitGroups: rrSorteig && rrPartir && rrScope !== 'inter_tag',
        ...(rrDoble ? { consecutiveLegs: true } : {}),
      };
    }
    if (metode === 'king_of_the_hill') {
      return {
        method: 'king_of_the_hill',
        topN: kothTopN ? parseInt(kothTopN) : null,
        carryStandingsFromPhaseIds: [],
        inheritStandings: kothCarry,
        scope: kothScope,
        tagIds: kothScope === 'all' ? [] : kothTagIds,
        entryExclusions: cleanEntryExclusions(kothExclusions),
      };
    }
    return { method: 'manual', allowCsvImport: true };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!nom.trim() || !startRound || !endRound) {
      setError('Cal nom, ronda inicial i ronda final');
      return;
    }
    const pp = puntuacioPayload(puntuacio);
    if ('error' in pp) {
      setError(pp.error);
      return;
    }
    setLoading(true);
    const res = await fetch(`/api/tournaments/${tournamentId}/phases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: nom.trim(),
        method: metode,
        startRound: parseInt(startRound),
        endRound: parseInt(endRound),
        tiebreakers: desempats,
        standingsLive,
        scoring: pp.scoring,
        standingsScope: pp.standingsScope,
        teamAggregation: pp.teamAggregation,
        participantsPerMatch,
        config: buildConfig(),
      }),
    });
    if (res.ok) {
      onDone();
    } else {
      setError(await readError(res, 'Error en crear la fase'));
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-1">
          <Input
            label="Nom de la fase"
            value={nom}
            onChange={e => setNom(e.target.value)}
            placeholder="ex. Fase de grups"
            required
          />
        </div>
        <Select label="Mètode" value={metode} onChange={e => setMetode(e.target.value)}>
          {METODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
        <div className="grid grid-cols-2 gap-2">
          <Input
            label="Ronda inicial"
            type="number"
            min={1}
            value={startRound}
            onChange={e => setStartRound(e.target.value)}
            placeholder={nextStart.toString()}
          />
          <Input
            label="Ronda final"
            type="number"
            min={startRound || 1}
            value={endRound}
            onChange={e => setEndRound(e.target.value)}
          />
        </div>
        {/*
          Mida de taula: amb més de dos, el suís i el rei del turó deixen de
          ser aplicables i els desempats basats en oponents desapareixen de la
          llista (docs/pla-rols.md §13.1 #8 i §12.10).
        */}
        <Input
          label="Jugadors per partida"
          type="number"
          min={2}
          max={8}
          value={participantsPerMatch.toString()}
          onChange={e => setParticipantsPerMatch(Math.max(2, parseInt(e.target.value) || 2))}
          hint={participantsPerMatch > 2 ? 'Només round robin i manual' : undefined}
        />
      </div>

      {metode === 'swiss_fide' && (
        <ConfigSwissFide
          scope={swissFideScope}
          setScope={setSwissFideScope}
          tagIds={swissFideTagIds}
          setTagIds={setSwissFideTagIds}
          carry={swissFideCarry}
          setCarry={setSwissFideCarry}
          expectedRounds={swissFideExpectedRounds}
          setExpectedRounds={setSwissFideExpectedRounds}
          fases={fases}
          tags={tags}
          entrants={entrants}
          exclusions={swissFideExclusions}
          setExclusions={setSwissFideExclusions}
        />
      )}
      {metode === 'swiss' && (
        <ConfigSwiss
          avoidRematches={swissAvoidRematches}
          setAvoidRematches={setSwissAvoidRematches}
          carry={swissCarry}
          setCarry={setSwissCarry}
          seedingCriteria={swissSeedingCriteria}
          setSeedingCriteria={setSwissSeedingCriteria}
          scope={swissScope}
          setScope={setSwissScope}
          tagIds={swissTagIds}
          setTagIds={setSwissTagIds}
          fases={fases}
          tags={tags}
          entrants={entrants}
          exclusions={swissExclusions}
          setExclusions={setSwissExclusions}
        />
      )}
      {metode === 'round_robin' && (
        <ConfigRoundRobin
          scope={rrScope}
          setScope={setRrScope}
          tagIds={rrTagIds}
          setTagIds={setRrTagIds}
          doble={rrDoble}
          setDoble={setRrDoble}
          sorteig={rrSorteig}
          setSorteig={setRrSorteig}
          partir={rrPartir}
          setPartir={setRrPartir}
          seguides
          tags={tags}
          tagExclusions={rrTagExclusions}
          setTagExclusions={setRrTagExclusions}
        />
      )}
      {metode === 'king_of_the_hill' && (
        <ConfigKotH
          topN={kothTopN}
          setTopN={setKothTopN}
          scope={kothScope}
          setScope={setKothScope}
          tagIds={kothTagIds}
          setTagIds={setKothTagIds}
          carry={kothCarry}
          setCarry={setKothCarry}
          fases={fases}
          tags={tags}
          entrants={entrants}
          exclusions={kothExclusions}
          setExclusions={setKothExclusions}
        />
      )}

      <DesempatsPicker participantsPerMatch={participantsPerMatch} value={desempats} onChange={setDesempats} />

      <ModeClassificacio value={standingsLive} onChange={setStandingsLive} />
      {scopeActual !== 'all' && <ApilaPerEtiqueta value={apila} onChange={setApila} />}

      <PuntuacioPicker value={puntuacio} onChange={setPuntuacio} />

      {error && <p className="text-sm text-loss">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" loading={loading}>Crear fase</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel·lar</Button>
      </div>
    </form>
  );
}

// ─── Sub-configuracions per mètode ───────────────────────────────────────────

/**
 * Tria de l'àmbit per etiqueta, compartida pels quatre mètodes automàtics
 * (docs/pla-rols.md §13.1 #8, Fase 2 de la migració grups→etiquetes): quines
 * etiquetes actuen de partició aquesta fase. Només Round Robin ofereix
 * "interetiquetes" (`allowInter`); als altres, partir és calcular-hi dins
 * una classificació independent per partició.
 */
const TAG_PICKER_COLORS = {
  accent: 'bg-accent-tint border-accent text-accent-ink',
  win: 'bg-win-tint border-win text-win',
} as const;

function TagScopePicker<S extends 'all' | 'intra_tag' | 'inter_tag'>({
  scope, setScope, tagIds, setTagIds, tags, allowInter, color = 'accent',
}: {
  scope: S;
  setScope: (v: S) => void;
  tagIds: string[];
  setTagIds: (v: string[]) => void;
  tags: Tag[];
  allowInter?: boolean;
  color?: keyof typeof TAG_PICKER_COLORS;
}) {
  function toggleTag(id: string) {
    setTagIds(tagIds.includes(id) ? tagIds.filter(t => t !== id) : [...tagIds, id]);
  }

  return (
    <div>
      <Select label="Àmbit" value={scope} onChange={e => setScope(e.target.value as S)}>
        <option value="all">Tots els jugadors (global)</option>
        <option value="intra_tag" disabled={tags.length === 0}>
          Per etiqueta (independent dins de cada una)
        </option>
        {allowInter && (
          <option value="inter_tag" disabled={tags.length < 2}>
            Interetiquetes (una etiqueta contra una altra)
          </option>
        )}
      </Select>
      {tags.length === 0 && scope !== 'all' && (
        <p className="text-xs text-accent-ink bg-accent-tint rounded p-2 mt-2">
          Cal crear etiquetes primer (pestanya Etiquetes).
        </p>
      )}
      {scope !== 'all' && tags.length > 0 && (
        <div className="mt-2">
          <p className="text-sm font-medium text-ink-2 mb-1">
            Etiquetes que actuen de partició
            {scope === 'inter_tag' && <span className="font-normal text-ink-3"> (cal triar-ne com a mínim 2)</span>}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {tags.map(t => {
              const actiu = tagIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTag(t.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    actiu ? TAG_PICKER_COLORS[color] : 'border-border text-ink-2 hover:border-ink-3'
                  }`}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
          {tagIds.length === 0 && (
            <p className="text-xs text-loss mt-1">Tria almenys una etiqueta.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Exclusió de parella concreta (dos jugadors), amb evitar/prohibir: "evitar"
 * és una restricció tova que el motor relaxa si cal (mai deixa ningú sense
 * jugar); "prohibir" és dura i pot deixar algú en bye. Disponible a Suís,
 * Suís FIDE i Rei del turó (docs/pla-rols.md, avisos i exclusions
 * d'aparellament).
 */
function EntryExclusionsEditor({
  entrants, rules, setRules,
}: {
  entrants: EntrantOption[];
  rules: EntryPairExclusion[];
  setRules: (v: EntryPairExclusion[]) => void;
}) {
  function updateRow(i: number, patch: Partial<EntryPairExclusion>) {
    setRules(rules.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function updateEntry(i: number, slot: 0 | 1, entryId: string) {
    const next: [string, string] = [...rules[i].entryIds] as [string, string];
    next[slot] = entryId;
    updateRow(i, { entryIds: next });
  }

  return (
    <div>
      <p className="text-sm font-medium text-ink-2 mb-1">Exclusions de parella concreta</p>
      <div className="space-y-1.5">
        {rules.map((r, i) => (
          <div key={i} className="flex items-center gap-1.5 flex-wrap">
            <select
              value={r.entryIds[0]}
              onChange={e => updateEntry(i, 0, e.target.value)}
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-surface flex-1 min-w-[8rem]"
            >
              <option value="">Jugador…</option>
              {entrants.filter(p => p.id !== r.entryIds[1]).map(p => (
                <option key={p.id} value={p.id}>{p.displayName}</option>
              ))}
            </select>
            <span className="text-xs text-ink-3">vs</span>
            <select
              value={r.entryIds[1]}
              onChange={e => updateEntry(i, 1, e.target.value)}
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-surface flex-1 min-w-[8rem]"
            >
              <option value="">Jugador…</option>
              {entrants.filter(p => p.id !== r.entryIds[0]).map(p => (
                <option key={p.id} value={p.id}>{p.displayName}</option>
              ))}
            </select>
            <div className="flex rounded-lg border border-border overflow-hidden text-xs font-semibold flex-shrink-0">
              <button
                type="button"
                onClick={() => updateRow(i, { mode: 'avoid' })}
                className={`px-2 py-1.5 cursor-pointer ${r.mode === 'avoid' ? 'bg-accent-tint text-accent-ink' : 'text-ink-3'}`}
              >
                Evitar
              </button>
              <button
                type="button"
                onClick={() => updateRow(i, { mode: 'forbid' })}
                className={`px-2 py-1.5 cursor-pointer ${r.mode === 'forbid' ? 'bg-loss-tint text-loss' : 'text-ink-3'}`}
              >
                Prohibir
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRules(rules.filter((_, idx) => idx !== i))}
              className="text-loss text-sm px-1.5 cursor-pointer flex-shrink-0"
              aria-label="Treure exclusió"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setRules([...rules, { mode: 'avoid', entryIds: ['', ''] }])}
        className="text-sm text-accent-ink font-medium mt-1.5 cursor-pointer"
      >
        + Afegeix exclusió
      </button>
    </div>
  );
}

/**
 * Exclusió entre dues etiquetes, només a Round Robin interetiquetes: és
 * l'únic mètode on dues etiquetes s'enfronten directament. Sense
 * commutador evitar/prohibir — aquí no hi ha cap cerca alternativa a
 * relaxar, així que sempre és una prohibició.
 */
function TagExclusionsEditor({
  tags, chosenTagIds, rules, setRules,
}: {
  tags: Tag[];
  chosenTagIds: string[];
  rules: TagPairExclusion[];
  setRules: (v: TagPairExclusion[]) => void;
}) {
  const disponibles = tags.filter(t => chosenTagIds.includes(t.id));

  function updateTag(i: number, slot: 0 | 1, tagId: string) {
    const next: [string, string] = [...rules[i].tagIds] as [string, string];
    next[slot] = tagId;
    setRules(rules.map((r, idx) => (idx === i ? { ...r, tagIds: next } : r)));
  }

  if (disponibles.length < 2) return null;

  return (
    <div>
      <p className="text-sm font-medium text-ink-2 mb-1">Exclou aquesta parella d&apos;etiquetes</p>
      <div className="space-y-1.5">
        {rules.map((r, i) => (
          <div key={i} className="flex items-center gap-1.5 flex-wrap">
            <select
              value={r.tagIds[0]}
              onChange={e => updateTag(i, 0, e.target.value)}
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-surface flex-1 min-w-[8rem]"
            >
              <option value="">Etiqueta…</option>
              {disponibles.filter(t => t.id !== r.tagIds[1]).map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <span className="text-xs text-ink-3">vs</span>
            <select
              value={r.tagIds[1]}
              onChange={e => updateTag(i, 1, e.target.value)}
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-surface flex-1 min-w-[8rem]"
            >
              <option value="">Etiqueta…</option>
              {disponibles.filter(t => t.id !== r.tagIds[0]).map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setRules(rules.filter((_, idx) => idx !== i))}
              className="text-loss text-sm px-1.5 cursor-pointer flex-shrink-0"
              aria-label="Treure exclusió"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setRules([...rules, { tagIds: ['', ''] }])}
        className="text-sm text-win font-medium mt-1.5 cursor-pointer"
      >
        + Afegeix exclusió
      </button>
    </div>
  );
}

const SEEDING_CRITERION_LABELS: Record<SeedingCriterion, string> = {
  points: 'Punts',
  elo:    'BARRUF',
  rank:   'Classificació',
  name:   'Nom',
};
const ALL_SEEDING_CRITERIA: SeedingCriterion[] = ['points', 'elo', 'rank', 'name'];

/**
 * Tria i ordre dels criteris de seeding, amb arrossegament — mateix patró
 * que `DesempatsPicker` (Pointer Events perquè funcioni també al mòbil):
 * es mostren en l'ordre triat, no en un ordre fix amb número al costat.
 */
function SeedingCriteriaPicker({
  value, onChange,
}: {
  value: SeedingCriterion[];
  onChange: (next: SeedingCriterion[]) => void;
}) {
  const noSeleccionats = ALL_SEEDING_CRITERIA.filter(c => !value.includes(c));

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  function handlePointerMove(e: React.PointerEvent) {
    if (dragIndex === null) return;
    for (const [idx, el] of itemRefs.current) {
      const rect = el.getBoundingClientRect();
      if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
        setOverIndex(idx);
        return;
      }
    }
  }

  function handlePointerUp() {
    if (dragIndex !== null && overIndex !== null && dragIndex !== overIndex) {
      const next = [...value];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(overIndex, 0, moved);
      onChange(next);
    }
    setDragIndex(null);
    setOverIndex(null);
  }

  function move(c: SeedingCriterion, dir: -1 | 1) {
    const i = value.indexOf(c);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  function remove(c: SeedingCriterion) {
    onChange(value.filter(x => x !== c));
  }

  function add(c: SeedingCriterion) {
    onChange([...value, c]);
  }

  return (
    <div>
      <p className="text-sm font-medium text-ink-2 mb-2">
        Ordre de seeding
        <span className="font-normal text-ink-3 ml-2">Arrossega per reordenar</span>
      </p>

      {value.length === 0 ? (
        <p className="text-xs text-ink-3 mb-2">Cap criteri triat.</p>
      ) : (
        <div className="space-y-1 mb-2">
          {value.map((c, i) => (
            <div
              key={c}
              ref={el => { if (el) itemRefs.current.set(i, el); else itemRefs.current.delete(i); }}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-2 bg-accent-tint border transition-colors ${
                dragIndex === i ? 'opacity-50' : overIndex === i && dragIndex !== null ? 'border-accent-ink' : 'border-accent'
              }`}
            >
              <button
                type="button"
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDragIndex(i); }}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="touch-none cursor-grab active:cursor-grabbing text-accent-ink p-1.5 -ml-1 flex-shrink-0"
                aria-label="Arrossega per reordenar"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="8" cy="6" r="1.6" /><circle cx="16" cy="6" r="1.6" />
                  <circle cx="8" cy="12" r="1.6" /><circle cx="16" cy="12" r="1.6" />
                  <circle cx="8" cy="18" r="1.6" /><circle cx="16" cy="18" r="1.6" />
                </svg>
              </button>
              <span className="w-4 text-xs font-mono text-accent-ink flex-shrink-0">{i + 1}.</span>
              <span className="text-sm flex-1 text-accent-ink font-medium truncate">{SEEDING_CRITERION_LABELS[c]}</span>
              <div className="flex gap-0.5 flex-shrink-0">
                <button type="button" onClick={() => move(c, -1)}
                  className="p-1 text-accent-ink disabled:opacity-30" disabled={i === 0} aria-label="Puja">▲</button>
                <button type="button" onClick={() => move(c, 1)}
                  className="p-1 text-accent-ink disabled:opacity-30" disabled={i === value.length - 1} aria-label="Baixa">▼</button>
              </div>
              <button type="button" onClick={() => remove(c)}
                className="p-1 text-accent-ink hover:text-loss flex-shrink-0" aria-label="Treu">✕</button>
            </div>
          ))}
        </div>
      )}

      {noSeleccionats.length > 0 && (
        <div>
          {value.length > 0 && <p className="text-xs text-ink-3 mb-1">Afegeix-ne:</p>}
          <div className="flex flex-wrap gap-1.5">
            {noSeleccionats.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => add(c)}
                className="px-2.5 py-1.5 rounded-lg border border-border text-xs text-ink-2 hover:border-ink-3 hover:bg-surface-2 transition-colors cursor-pointer"
              >
                + {SEEDING_CRITERION_LABELS[c]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ConfigSwiss({
  avoidRematches, setAvoidRematches, carry, setCarry,
  seedingCriteria, setSeedingCriteria, scope, setScope, tagIds, setTagIds, fases, tags,
  entrants, exclusions, setExclusions,
}: {
  avoidRematches: boolean;
  setAvoidRematches: (v: boolean) => void;
  carry: boolean;
  setCarry: (v: boolean) => void;
  seedingCriteria: SeedingCriterion[];
  setSeedingCriteria: (v: SeedingCriterion[]) => void;
  scope: 'all' | 'intra_tag';
  setScope: (v: 'all' | 'intra_tag') => void;
  tagIds: string[];
  setTagIds: (v: string[]) => void;
  fases: Fase[];
  tags: Tag[];
  entrants: EntrantOption[];
  exclusions: EntryPairExclusion[];
  setExclusions: (v: EntryPairExclusion[]) => void;
}) {
  return (
    <div className="bg-accent-tint rounded-lg p-4 space-y-3">
      <p className="text-xs font-semibold text-accent-ink uppercase tracking-wide">Configuració Suís</p>
      <label className="flex items-center gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={avoidRematches} onChange={e => setAvoidRematches(e.target.checked)} className="accent-current text-accent" />
        Evitar revanxes
      </label>

      <TagScopePicker scope={scope} setScope={setScope} tagIds={tagIds} setTagIds={setTagIds} tags={tags} />

      <EntryExclusionsEditor entrants={entrants} rules={exclusions} setRules={setExclusions} />

      <SeedingCriteriaPicker value={seedingCriteria} onChange={setSeedingCriteria} />

      {fases.length > 0 && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={carry}
            onChange={e => setCarry(e.target.checked)}
            className="mt-1 accent-current text-accent"
          />
          <span>
            <span className="block text-sm font-medium text-ink-2">Heretar la classificació de les fases anteriors</span>
            <span className="block text-xs text-ink-3">
              Compten tots els resultats de les fases anteriors, a més dels d&apos;aquesta. Si no es marca, la classificació parteix de zero.
            </span>
          </span>
        </label>
      )}
    </div>
  );
}

function ConfigSwissFide({
  scope, setScope, tagIds, setTagIds, carry, setCarry, expectedRounds, setExpectedRounds, fases, tags,
  entrants, exclusions, setExclusions,
}: {
  scope: 'all' | 'intra_tag';
  setScope: (v: 'all' | 'intra_tag') => void;
  tagIds: string[];
  setTagIds: (v: string[]) => void;
  carry: boolean;
  setCarry: (v: boolean) => void;
  expectedRounds: string;
  setExpectedRounds: (v: string) => void;
  fases: Fase[];
  tags: Tag[];
  entrants: EntrantOption[];
  exclusions: EntryPairExclusion[];
  setExclusions: (v: EntryPairExclusion[]) => void;
}) {
  return (
    <div className="bg-accent-tint rounded-lg p-4 space-y-3">
      <p className="text-xs font-semibold text-accent-ink uppercase tracking-wide">Configuració Suís FIDE</p>
      <p className="text-xs text-accent-ink">
        Usa l&apos;algorisme holandès FIDE amb matching global òptim (blossom). Gestiona automàticament revanxes, floats i bye.
      </p>
      <TagScopePicker scope={scope} setScope={setScope} tagIds={tagIds} setTagIds={setTagIds} tags={tags} />
      <EntryExclusionsEditor entrants={entrants} rules={exclusions} setRules={setExclusions} />
      <Input
        label="Total de rondes previstes (opcional)"
        type="number"
        min={1}
        value={expectedRounds}
        onChange={e => setExpectedRounds(e.target.value)}
        placeholder="ex. 7"
      />
      <p className="text-xs text-ink-3">
        Indica el total de rondes per optimitzar l&apos;assignació del bye a les darreres rondes.
      </p>
      {fases.length > 0 && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={carry}
            onChange={e => setCarry(e.target.checked)}
            className="mt-1 accent-current text-accent"
          />
          <span>
            <span className="block text-sm font-medium text-ink-2">Heretar la classificació de les fases anteriors</span>
            <span className="block text-xs text-ink-3">
              Compten tots els resultats de les fases anteriors, a més dels d&apos;aquesta. Si no es marca, la classificació parteix de zero.
            </span>
          </span>
        </label>
      )}
    </div>
  );
}

function ConfigRoundRobin({
  scope, setScope, tagIds, setTagIds, doble, setDoble, sorteig, setSorteig, partir, setPartir, seguides = true, tags, tagExclusions, setTagExclusions,
}: {
  scope: 'all' | 'intra_tag' | 'inter_tag';
  setScope: (v: 'all' | 'intra_tag' | 'inter_tag') => void;
  tagIds: string[];
  setTagIds: (v: string[]) => void;
  doble: boolean;
  setDoble: (v: boolean) => void;
  sorteig: boolean;
  setSorteig: (v: boolean) => void;
  partir: boolean;
  setPartir: (v: boolean) => void;
  /** Doble volta sense sorteig com a anada i tornada seguides (fases noves). */
  seguides?: boolean;
  tags: Tag[];
  tagExclusions: TagPairExclusion[];
  setTagExclusions: (v: TagPairExclusion[]) => void;
}) {
  return (
    <div className="bg-win-tint rounded-lg p-4 space-y-3">
      <p className="text-xs font-semibold text-win uppercase tracking-wide">Configuració Round Robin</p>
      <TagScopePicker
        scope={scope}
        setScope={setScope}
        tagIds={tagIds}
        setTagIds={setTagIds}
        tags={tags}
        allowInter={!sorteig}
        color="win"
      />
      {scope === 'inter_tag' && (
        <TagExclusionsEditor
          tags={tags}
          chosenTagIds={tagIds}
          rules={tagExclusions}
          setRules={setTagExclusions}
        />
      )}
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input
          type="checkbox"
          checked={sorteig}
          disabled={scope === 'inter_tag'}
          onChange={e => setSorteig(e.target.checked)}
          className="mt-1 accent-current text-win"
        />
        <span>
          <span className="block">Sorteig</span>
          <span className="block text-xs text-ink-3">
            En lloc del round robin sencer, una sola ronda a l&apos;atzar dins de cada etiqueta (o de tothom).
            Si algú ha abandonat i el grup queda senar, a qui li tocaria fa bye.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={doble} onChange={e => setDoble(e.target.checked)} className="mt-1 accent-current text-win" />
        {sorteig ? (
          <span>
            <span className="block">Anada i tornada</span>
            <span className="block text-xs text-ink-3">
              La segona ronda de la fase repeteix les parelles de l&apos;anada amb els seients girats.
            </span>
          </span>
        ) : (
          seguides ? (
            <span>
              <span className="block">Anada i tornada</span>
              <span className="block text-xs text-ink-3">
                Cada parella juga dues partides seguides, amb els seients girats: les dues rondes es creen i es generen
                alhora. La fase necessita el doble de rondes que un round robin d&apos;una volta.
              </span>
            </span>
          ) : (
            <span>
              <span className="block">Doble volta</span>
              <span className="block text-xs text-ink-3">
                Cada parella juga dos cops; la segona volta es juga al final, quan s&apos;acaba la primera.
              </span>
            </span>
          )
        )}
      </label>
      {sorteig && (
        <label className="flex items-start gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={partir} onChange={e => setPartir(e.target.checked)} className="mt-1 accent-current text-win" />
          <span>
            <span className="block">Eliminatòria per posicions</span>
            <span className="block text-xs text-ink-3">
              Guanya qui suma més punts a les partides de la fase; si empaten, la mitjana de punts a favor del
              campionat i després els bingos. En tancar la fase, cada grup es parteix per la meitat (guanyadors a
              dalt) i la fase següent aparella dins dels grups nous. Es juguen totes les partides: no es tenen en
              compte les absències, i qui abandona es dona de baixa (el rival fa bye i passa).
            </span>
          </span>
        </label>
      )}
      {sorteig && (
        <p className="text-xs text-ink-3">La fase ha de tenir {doble ? 'dues rondes' : 'una ronda'}.</p>
      )}
    </div>
  );
}

function ConfigKotH({
  topN, setTopN, scope, setScope, tagIds, setTagIds, carry, setCarry, fases, tags,
  entrants, exclusions, setExclusions,
}: {
  topN: string;
  setTopN: (v: string) => void;
  scope: 'all' | 'intra_tag';
  setScope: (v: 'all' | 'intra_tag') => void;
  tagIds: string[];
  setTagIds: (v: string[]) => void;
  carry: boolean;
  setCarry: (v: boolean) => void;
  fases: Fase[];
  tags: Tag[];
  entrants: EntrantOption[];
  exclusions: EntryPairExclusion[];
  setExclusions: (v: EntryPairExclusion[]) => void;
}) {
  return (
    <div className="bg-accent-tint rounded-lg p-4 space-y-3">
      <p className="text-xs font-semibold text-accent-ink uppercase tracking-wide">Configuració Rei del turó</p>
      <Input
        label="Limitar als N millors (deixar buit per a tots)"
        type="number"
        min={2}
        value={topN}
        onChange={e => setTopN(e.target.value)}
        placeholder="ex. 8"
      />
      <TagScopePicker scope={scope} setScope={setScope} tagIds={tagIds} setTagIds={setTagIds} tags={tags} />
      <EntryExclusionsEditor entrants={entrants} rules={exclusions} setRules={setExclusions} />
      {fases.length > 0 && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={carry}
            onChange={e => setCarry(e.target.checked)}
            className="mt-1 accent-current text-accent"
          />
          <span>
            <span className="block text-sm font-medium text-ink-2">Heretar la classificació de les fases anteriors</span>
            <span className="block text-xs text-ink-3">
              Compten tots els resultats de les fases anteriors, a més dels d&apos;aquesta. Si no es marca, la classificació parteix de zero.
            </span>
          </span>
        </label>
      )}
    </div>
  );
}
