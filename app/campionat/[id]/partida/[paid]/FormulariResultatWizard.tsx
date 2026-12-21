'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { readError } from '@/lib/http';
import PhotoStep, { type OcrParticipantFields } from '@/components/forms/PhotoStep';
import { BOARD_PREMIUMS, checkBoardGrid, GRID_SIZE, TILE_DISTRIBUTION, type BoardCheck } from '@/lib/scrabble-tiles';

export interface QuestionDef {
  id: string;
  key: string;
  isBuiltin: boolean;
  type: 'value' | 'wordvalue' | 'image';
  scope: 'match' | 'participant';
  label: string;
  label1: string | null;
  label2: string | null;
  answerType: 'text' | 'number' | null;
  /** Claude la busca a la foto del full. */
  aiRead?: boolean;
}

export interface ExistingAnswer {
  questionId: string;
  entryId: string | null;
  textValue: string | null;
  numberValue: number | null;
  imageUrl: string | null;
}

export interface ParticipantVista {
  entryId: string;
  displayName: string;
  score: number | null;
}

interface Props {
  partida: { id: string; participants: ParticipantVista[]; teResultat: boolean };
  tournamentId: string;
  roundId: string;
  potEditar: boolean;
  questions: QuestionDef[];
  existingAnswers: ExistingAnswer[];
  /** Número de la ronda següent si encara se'n juguen més; null si no cal preguntar. */
  properaRonda?: number | null;
  continuaInicial?: Record<string, boolean>;
}

type Slot = { text: string; number: string; imageUrl: string };
type Values = Record<string, Slot>;

const EMPTY_SLOT: Slot = { text: '', number: '', imageUrl: '' };

function slotKey(questionId: string, entryId: string | null) {
  return `${questionId}:${entryId ?? 'm'}`;
}

/** Una pregunta d'àmbit `participant` es contesta un cop per cadira. */
function targetsFor(q: QuestionDef, participants: ParticipantVista[]): (string | null)[] {
  return q.scope === 'participant' ? participants.map((p) => p.entryId) : [null];
}

function initialValues(
  participants: ParticipantVista[],
  questions: QuestionDef[],
  existingAnswers: ExistingAnswer[]
): Values {
  const values: Values = {};
  for (const question of questions) {
    for (const target of targetsFor(question, participants)) {
      const key = slotKey(question.id, target);

      // La puntuació no és una resposta: viu a la participació, perquè és el
      // que determina la posició i els punts (docs/pla-rols.md §12.10).
      if (question.key === 'score' && target) {
        const participant = participants.find((p) => p.entryId === target);
        values[key] = { ...EMPTY_SLOT, number: participant?.score?.toString() ?? '' };
        continue;
      }

      const existing = existingAnswers.find(
        (a) => a.questionId === question.id && (a.entryId ?? null) === target
      );
      values[key] = {
        text: existing?.textValue ?? '',
        number: existing?.numberValue?.toString() ?? '',
        imageUrl: existing?.imageUrl ?? '',
      };
    }
  }
  return values;
}

export default function FormulariResultatWizard({
  partida,
  tournamentId,
  roundId,
  potEditar,
  questions,
  existingAnswers,
  properaRonda = null,
  continuaInicial = {},
}: Props) {
  const router = useRouter();
  // A la partida es sorteja manualment qui comença: l'ordre assignat es pot invertir.
  const [intercanviat, setIntercanviat] = useState(false);
  const participants =
    intercanviat && partida.participants.length === 2 ? [...partida.participants].reverse() : partida.participants;
  const [showForm, setShowForm] = useState(!partida.teResultat);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Values>(() =>
    initialValues(participants, questions, existingAnswers)
  );
  const [continuen, setContinuen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(participants.map((p) => [p.entryId, continuaInicial[p.entryId] ?? true]))
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [boardCheck, setBoardCheck] = useState<BoardCheck | null>(null);

  // Pas de «continueu?» (si en queden de rondes) i pas de confirmació, al final.
  const continuacioStepIndex = properaRonda !== null ? questions.length : -1;
  const totalSteps = questions.length + (properaRonda !== null ? 1 : 0) + 1;
  const confirmStepIndex = totalSteps - 1;

  function setSlot(questionId: string, entryId: string | null, patch: Partial<Slot>) {
    const key = slotKey(questionId, entryId);
    setValues((v) => ({ ...v, [key]: { ...(v[key] ?? EMPTY_SLOT), ...patch } }));
  }

  /** L'OCR arriba per participant (en ordre de cadira) i per clau de pregunta. */
  function applyOcr(fields: OcrParticipantFields[]) {
    setValues((v) => {
      const next = { ...v };
      const llegides = questions.filter((q) => q.aiRead && q.scope === 'participant' && q.type !== 'image');

      participants.forEach((participant, i) => {
        for (const q of llegides) {
          const read = fields[i]?.[q.key];
          if (!read) continue;
          const key = slotKey(q.id, participant.entryId);
          const actual = next[key] ?? EMPTY_SLOT;
          if (q.type === 'wordvalue') {
            if (!read.text) continue;
            next[key] = { ...actual, text: read.text, number: read.number != null ? String(read.number) : actual.number };
          } else if (q.answerType === 'number') {
            if (read.number != null) next[key] = { ...actual, number: String(read.number) };
          } else if (read.text) {
            next[key] = { ...actual, text: read.text };
          }
        }
      });
      return next;
    });
  }

  async function handleSubmit() {
    setLoading(true);
    setError('');

    const scoreQ = questions.find((q) => q.key === 'score');

    const participantsPayload = participants.map((participant) => {
      const slot = scoreQ ? values[slotKey(scoreQ.id, participant.entryId)] : undefined;
      return {
        entryId: participant.entryId,
        score: slot?.number ? parseInt(slot.number) : null,
      };
    });

    const answers = questions
      .filter((q) => q.key !== 'score')
      .flatMap((q) =>
        targetsFor(q, participants).map((entryId) => {
          const slot = values[slotKey(q.id, entryId)] ?? EMPTY_SLOT;
          if (q.type === 'image') {
            return { questionId: q.id, entryId, imageUrl: slot.imageUrl || null };
          }
          if (q.type === 'wordvalue') {
            return {
              questionId: q.id,
              entryId,
              textValue: slot.text || null,
              numberValue: slot.number ? parseInt(slot.number) : null,
            };
          }
          if (q.answerType === 'number') {
            return {
              questionId: q.id,
              entryId,
              numberValue: slot.number ? parseInt(slot.number) : null,
            };
          }
          return { questionId: q.id, entryId, textValue: slot.text || null };
        })
      );

    const res = await fetch(`/api/tournaments/${tournamentId}/rounds/${roundId}/result`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId: partida.id,
        participants: participantsPayload,
        answers,
        ...(intercanviat && participants.length === 2 ? { swapSeats: true } : {}),
        ...(properaRonda !== null ? { continues: continuen } : {}),
      }),
    });

    if (res.ok) {
      setShowForm(false);
      setIntercanviat(false);
      router.refresh();
    } else {
      setError(await readError(res, 'Error en desar el resultat'));
      setLoading(false);
    }
  }

  if (!potEditar) return null;

  if (!showForm) {
    return (
      <Button variant="secondary" onClick={() => setShowForm(true)}>
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
          />
        </svg>
        Modifica el resultat
      </Button>
    );
  }

  const currentQuestion = step < questions.length ? questions[step] : null;
  const stepTitle = currentQuestion
    ? currentQuestion.label
    : step === continuacioStepIndex
      ? `Ronda ${properaRonda}`
      : 'Confirma';
  const progressPct = Math.round(((step + 1) / totalSteps) * 100);

  return (
    <Card padding={false}>
      {step === confirmStepIndex && (
        <p className="rounded-t-2xl bg-accent-tint border-b border-accent px-5 py-3 text-sm font-medium text-accent-ink">
          Encara no s&apos;ha desat res: prem <strong>Confirma el resultat</strong> perquè quedi registrat.
        </p>
      )}
      <div className="px-5 pt-5">
        <div className="flex items-center justify-between text-xs text-ink-3 mb-2">
          <span>
            Pas {step + 1} de {totalSteps}
          </span>
          <span className="font-medium">{stepTitle}</span>
        </div>
        <div className="h-1 rounded-full bg-surface-2 overflow-hidden mb-5">
          <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="px-5 pb-5">
        {partida.participants.length === 2 && step < confirmStepIndex && (
          <button
            type="button"
            disabled={loading}
            onClick={() => setIntercanviat((v) => !v)}
            className="mb-3 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm font-medium text-ink-2 disabled:opacity-50"
          >
            ⇅ Intercanvia jugador 1 i 2{intercanviat ? ' (intercanviats)' : ''}
          </button>
        )}
        {currentQuestion && (
          <QuestionStep
            question={currentQuestion}
            matchId={partida.id}
            participants={participants}
            values={values}
            setSlot={setSlot}
            applyOcr={applyOcr}
            boardCheck={boardCheck}
            onBoardCheck={setBoardCheck}
            disabled={loading}
          />
        )}

        {step === confirmStepIndex && (
          <ConfirmStep
            questions={questions}
            participants={participants}
            values={values}
            continuacio={properaRonda !== null ? { properaRonda, value: continuen } : null}
          />
        )}

        {step === continuacioStepIndex && properaRonda !== null && (
          <ContinuacioStep
            properaRonda={properaRonda}
            participants={participants}
            value={continuen}
            onChange={setContinuen}
          />
        )}

        {error && <p className="text-sm text-loss mt-4">{error}</p>}
      </div>

      {/* Sempre visible: enganxada a baix de la pantalla, també amb el teclat obert. */}
      <div
        className="sticky bottom-0 z-10 flex gap-2 px-5 pt-3 bg-surface border-t border-border rounded-b-2xl shadow-[0_-6px_12px_-8px_rgba(0,0,0,0.15)]"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <Button
          variant="secondary"
          className="flex-1 py-4 text-base"
          disabled={step === 0 || loading}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          Enrere
        </Button>
        {step < confirmStepIndex ? (
          <Button
            className="flex-[2] py-4 text-lg"
            disabled={loading}
            onClick={() => setStep((s) => Math.min(confirmStepIndex, s + 1))}
          >
            Següent
          </Button>
        ) : (
          <Button className="flex-[2] py-4 text-lg bg-win! hover:bg-win!" loading={loading} onClick={handleSubmit}>
            Confirma el resultat
          </Button>
        )}
      </div>
    </Card>
  );
}

/** Els dos primers seients tenen color propi; a partir del tercer, neutre. */
const SEAT_STYLES = [
  { card: 'border-accent bg-accent-tint', dot: 'bg-accent' },
  { card: 'border-p2 bg-p2-tint', dot: 'bg-p2' },
  { card: 'border-border bg-surface-2', dot: 'bg-ink-3' },
];

function ParticipantCard({
  seat,
  name,
  children,
}: {
  seat: number | null;
  name?: string;
  children: React.ReactNode;
}) {
  if (seat === null) {
    return <div className="rounded-2xl border-2 border-dashed border-border p-4">{children}</div>;
  }
  const style = SEAT_STYLES[Math.min(seat, SEAT_STYLES.length - 1)];
  return (
    <div className={`rounded-2xl border-2 p-4 ${style.card}`}>
      <div className="flex items-center gap-2 mb-3">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-display font-bold text-surface flex-shrink-0 ${style.dot}`}
        >
          {seat + 1}
        </span>
        <span className="font-semibold text-sm text-ink truncate">{name}</span>
      </div>
      {children}
    </div>
  );
}

function questionSubtitle(q: QuestionDef): string {
  if (q.isBuiltin) {
    switch (q.key) {
      case 'score':
        return 'Introdueix la puntuació de cada jugador';
      case 'bingos':
        return 'Quantes vegades ha col·locat les 7 fitxes?';
      case 'best_word':
        return 'La paraula amb més punts de cada jugador';
      case 'best_letter_word':
        return 'Opcional — la millor jugada amb Ç, L·L, NY, Q, X…';
      case 'sheet_image':
        return 'Es desarà al servidor i es podrà veure en repassar la partida';
      case 'board_image':
        return "Opcional — l'estat final del tauler";
    }
  }
  if (q.type === 'image') return 'Es desarà al servidor i es podrà veure en repassar la partida';
  if (q.type === 'wordvalue') {
    return q.scope === 'participant' ? 'Paraula i puntuació de cada jugador' : 'Paraula i puntuació de la partida';
  }
  return q.scope === 'participant' ? 'Introdueix el valor de cada jugador' : 'Introdueix el valor de la partida';
}

function QuestionStep({
  question,
  matchId,
  participants,
  values,
  setSlot,
  applyOcr,
  boardCheck,
  onBoardCheck,
  disabled,
}: {
  question: QuestionDef;
  matchId: string;
  participants: ParticipantVista[];
  values: Values;
  setSlot: (questionId: string, entryId: string | null, patch: Partial<Slot>) => void;
  applyOcr: (fields: OcrParticipantFields[]) => void;
  boardCheck: BoardCheck | null;
  onBoardCheck: (check: BoardCheck | null) => void;
  disabled: boolean;
}) {
  const targets = targetsFor(question, participants);

  return (
    <div className="space-y-3">
      <div className="text-center mb-1">
        <div className="font-display font-bold text-xl text-ink">{question.label}</div>
        <div className="text-sm text-ink-3 mt-0.5">{questionSubtitle(question)}</div>
      </div>
      {targets.map((entryId, i) => {
        const slot = values[slotKey(question.id, entryId)] ?? EMPTY_SLOT;
        const participant = entryId ? participants.find((p) => p.entryId === entryId) : undefined;

        return (
          <ParticipantCard
            key={entryId ?? 'm'}
            seat={entryId ? i : null}
            name={participant?.displayName}
          >
            {question.type === 'value' && (
              <input
                type={question.answerType === 'number' ? 'number' : 'text'}
                inputMode={question.answerType === 'number' ? 'numeric' : undefined}
                disabled={disabled}
                className="w-full text-center bg-transparent border-none outline-none font-display font-bold text-[40px] text-ink placeholder:text-ink-3"
                placeholder="0"
                value={question.answerType === 'number' ? slot.number : slot.text}
                onChange={(e) =>
                  setSlot(
                    question.id,
                    entryId,
                    question.answerType === 'number' ? { number: e.target.value } : { text: e.target.value }
                  )
                }
              />
            )}
            {question.type === 'wordvalue' && (
              <div className="grid grid-cols-[1fr_90px] gap-2">
                <Input
                  disabled={disabled}
                  placeholder={question.label1 ?? 'Paraula'}
                  value={slot.text}
                  onChange={(e) => setSlot(question.id, entryId, { text: e.target.value })}
                />
                <Input
                  type="number"
                  disabled={disabled}
                  placeholder={question.label2 ?? 'Punts'}
                  value={slot.number}
                  onChange={(e) => setSlot(question.id, entryId, { number: e.target.value })}
                />
              </div>
            )}
            {question.type === 'image' && (
              <PhotoStep
                matchId={matchId}
                kind={question.key === 'board_image' ? 'board' : 'sheet'}
                names={participants.map((p) => p.displayName)}
                currentUrl={slot.imageUrl}
                disabled={disabled}
                onUploaded={(url, fields, board) => {
                  setSlot(question.id, entryId, { imageUrl: url });
                  if (fields) applyOcr(fields);
                  if (question.key === 'board_image') onBoardCheck(board ?? null);
                }}
                onRemove={() => {
                  setSlot(question.id, entryId, { imageUrl: '' });
                  if (question.key === 'board_image') onBoardCheck(null);
                }}
              />
            )}
            {question.key === 'board_image' && boardCheck && <BoardCheckView check={boardCheck} onChange={onBoardCheck} />}
          </ParticipantCard>
        );
      })}
    </div>
  );
}

/** Color de fons de les caselles de premi buides, com al tauler. */
const PREMI_CLASSE: Record<string, string> = {
  T: 'bg-loss-tint',
  D: 'bg-accent-tint',
  '*': 'bg-accent-tint',
  t: 'bg-p2-tint',
  d: 'bg-win-tint',
  '.': 'bg-surface',
};

/** Resultat de comptar les fitxes del tauler amb la distribució oficial; informatiu, no bloqueja. */
function BoardCheckView({ check, onChange }: { check: BoardCheck; onChange: (check: BoardCheck) => void }) {
  const lletres = Object.keys(TILE_DISTRIBUTION).filter((t) => (check.counts[t] ?? 0) > 0);
  return (
    <div className="mt-3 space-y-2 text-sm">
      {check.problems.length === 0 ? (
        <p className="rounded-xl bg-win-tint border border-win px-3 py-2 text-win font-medium">
          Claude ha comptat {check.total} fitxes al tauler i cap lletra supera la distribució oficial.
        </p>
      ) : (
        <div className="rounded-xl bg-loss-tint border border-loss px-3 py-2 text-loss">
          <p className="font-semibold">Revisa el tauler: hi ha fitxes de més.</p>
          <ul className="mt-1 list-disc pl-5">
            {check.problems.map((p) => (
              <li key={p.tile}>
                {p.tile === '?' ? 'Escarrassos' : p.tile}: {p.counted} comptades, màxim {p.max}
              </li>
            ))}
          </ul>
        </div>
      )}
      {check.missing.length > 0 && (
        <p className="text-xs text-ink-2">
          <span className="font-semibold">Falten {check.missing.reduce((n, m) => n + m.count, 0)} fitxes</span> (no són al
          tauler: faristols, bossa o sense llegir):{' '}
          {check.missing.map((m) => `${m.tile === '?' ? 'Escarràs' : m.tile}${m.count > 1 ? ` ×${m.count}` : ''}`).join(', ')}.
        </p>
      )}
      {check.unknown.length > 0 && (
        <p className="text-xs text-loss">Lletres que no existeixen al joc: {check.unknown.join(', ')}.</p>
      )}
      {check.note && <p className="text-xs text-ink-3">Nota de Claude: {check.note}</p>}
      {check.grid && (
        <details className="text-xs text-ink-3" open={check.problems.length > 0}>
          <summary className="cursor-pointer">Tauler llegit per Claude (corregeix-ne les caselles)</summary>
          <p className="mt-1">Buit = sense fitxa · ? = escarràs · L·L i NY són una sola fitxa. El recompte s&apos;actualitza en editar.</p>
          <div className="mt-2 overflow-x-auto">
            <div className="inline-grid gap-px bg-border p-px" style={{ gridTemplateColumns: `repeat(${GRID_SIZE}, 2rem)` }}>
              {check.grid.flatMap((fila, r) =>
                fila.map((cel, c) => (
                  <input
                    key={`${r}-${c}`}
                    value={cel}
                    maxLength={3}
                    aria-label={`Fila ${r + 1}, columna ${c + 1}`}
                    onChange={(e) => {
                      const grid = check.grid!.map((f) => [...f]);
                      grid[r][c] = e.target.value.toUpperCase().trim();
                      onChange(checkBoardGrid(grid, check.note));
                    }}
                    className={`h-8 w-8 text-center text-xs font-semibold uppercase outline-none focus:ring-1 focus:ring-accent ${
                      cel ? 'bg-ink text-surface' : `text-ink ${PREMI_CLASSE[BOARD_PREMIUMS[r]?.[c] ?? '.'] ?? 'bg-surface'}`
                    }`}
                  />
                ))
              )}
            </div>
          </div>
        </details>
      )}
      <details className="text-xs text-ink-3">
        <summary className="cursor-pointer">Recompte per lletra</summary>
        <p className="mt-1 tabular-nums">
          {lletres.map((t) => `${t === '?' ? 'Escarràs' : t} ${check.counts[t]}/${TILE_DISTRIBUTION[t]}`).join(' · ') || 'Cap fitxa llegida.'}
        </p>
      </details>
    </div>
  );
}

function answerSummary(q: QuestionDef, slot: Slot | undefined): string {
  const s = slot ?? EMPTY_SLOT;
  if (q.type === 'image') return s.imageUrl ? 'Adjuntada' : 'Sense adjuntar';
  if (q.type === 'wordvalue') return s.text ? `${s.text} (${s.number || 0})` : '—';
  return (q.answerType === 'number' ? s.number : s.text) || '—';
}

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-ink-3 min-w-0 truncate">{label}</span>
      <span className="text-ink font-medium text-right flex-shrink-0 max-w-[55%] truncate">{value}</span>
    </div>
  );
}

function ConfirmStep({
  questions,
  participants,
  values,
  continuacio,
}: {
  questions: QuestionDef[];
  participants: ParticipantVista[];
  values: Values;
  continuacio: { properaRonda: number; value: Record<string, boolean> } | null;
}) {
  const scoreQ = questions.find((q) => q.key === 'score');
  const participantQuestions = questions.filter((q) => q.scope === 'participant' && q.id !== scoreQ?.id);
  const matchQuestions = questions.filter((q) => q.scope === 'match');

  return (
    <div className="space-y-3">
      {participants.map((participant) => {
        const scoreSlot = scoreQ ? values[slotKey(scoreQ.id, participant.entryId)] : undefined;
        return (
          <div key={participant.entryId} className="rounded-2xl border border-border p-3.5">
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <span className="text-sm font-semibold text-ink truncate">{participant.displayName}</span>
              {scoreQ && (
                <span className="font-display font-bold text-xl tabular-nums text-ink flex-shrink-0">
                  {scoreSlot?.number || '—'}
                </span>
              )}
            </div>
            {continuacio && (
              <div className="mb-1">
                <ConfirmRow
                  label={`Ronda ${continuacio.properaRonda}`}
                  value={(continuacio.value[participant.entryId] ?? true) ? 'continua' : 'marxa'}
                />
              </div>
            )}
            {participantQuestions.length > 0 && (
              <div className="space-y-1">
                {participantQuestions.map((q) => (
                  <ConfirmRow
                    key={q.id}
                    label={q.label}
                    value={answerSummary(q, values[slotKey(q.id, participant.entryId)])}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}

      {matchQuestions.length > 0 && (
        <div className="rounded-2xl border border-border p-3.5 space-y-1">
          {matchQuestions.map((q) => (
            <ConfirmRow key={q.id} label={q.label} value={answerSummary(q, values[slotKey(q.id, null)])} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Pas propi, com les preguntes del formulari: continueu a la ronda següent?
 * Sí per defecte, perquè és el cas habitual. Si algú marxa, dir-ho aquí
 * evita haver de refer els aparellaments quan ja estan fets.
 */
function ContinuacioStep({
  properaRonda,
  participants,
  value,
  onChange,
}: {
  properaRonda: number;
  participants: ParticipantVista[];
  value: Record<string, boolean>;
  onChange: (v: Record<string, boolean>) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="text-center mb-1">
        <div className="font-display font-bold text-xl text-ink">Continueu a la ronda {properaRonda}?</div>
        <div className="text-sm text-ink-3 mt-0.5">Si algú marxa, no el posarem en cap taula</div>
      </div>
      {participants.map((p, i) => {
        const continua = value[p.entryId] ?? true;
        return (
          <ParticipantCard key={p.entryId} seat={i} name={p.displayName}>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...value, [p.entryId]: true })}
                className={`rounded-xl py-4 font-display font-bold text-xl transition-colors ${
                  continua ? 'bg-win text-surface' : 'bg-surface text-ink-3 border border-border'
                }`}
              >
                Sí
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...value, [p.entryId]: false })}
                className={`rounded-xl py-4 font-display font-bold text-xl transition-colors ${
                  !continua ? 'bg-loss text-surface' : 'bg-surface text-ink-3 border border-border'
                }`}
              >
                No
              </button>
            </div>
          </ParticipantCard>
        );
      })}
    </div>
  );
}
