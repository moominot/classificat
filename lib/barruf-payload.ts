/**
 * Construcció (pura, sense base de dades) del cos de `POST /api/v1/campionats`
 * del BARRUF. `lib/barruf-export.ts` hi carrega les dades i aquí es decideix
 * què s'envia: només es posa un camp opcional si hi ha dada, mai s'inventa res.
 *
 * Regles de l'API: una partida entre 2 jugadors; `jugador_2: null` = descans;
 * les de més de 2 participants (equips) no es poden representar i es compten a
 * `partidesOmeses`; `dades` és lliure (màx. 10.000 caràcters) i els enllaços han
 * de ser URL públiques.
 */

export interface CampionatExtra {
  data: string; // AAAA-MM-DD
  organitzador?: string;
  clubOrganitzador?: string;
}

export interface PayloadInput {
  tournament: {
    slug: string;
    name: string;
    status: string;
    location?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    info?: string | null;
  };
  extra: CampionatExtra;
  /** Darrera ronda prevista (la major `endRound` de les fases). */
  plannedRounds?: number;
  /** Adreça pública de l'app, per convertir les imatges en URL absolutes. */
  baseUrl?: string | null;
  entries: { id: string; displayName: string; barrufNumero: number | null }[];
  rounds: { id: string; number: number }[];
  matches: { id: string; roundId: string; tableNumber: number | null; location: string | null; comments: string | null }[];
  participants: {
    id: string;
    matchId: string;
    entryId: string;
    seat: number;
    score: number | null;
    rank: number | null;
    outcome: string | null;
  }[];
  questions: {
    id: string;
    key: string;
    isBuiltin: boolean;
    type: string;
    scope: string;
    label: string;
    answerType: string | null;
  }[];
  answers: {
    matchId: string;
    participantId: string | null;
    questionId: string;
    textValue: string | null;
    numberValue: number | null;
    imageUrl: string | null;
  }[];
}

export const DADES_MAX_CHARS = 10_000;

const BUILTIN_KEYS = new Set(['score', 'bingos', 'best_word', 'best_letter_word', 'sheet_image', 'board_image']);

/** Una URL pública, o undefined si no se'n pot construir (mai una ruta interna). */
export function publicUrl(path: string | null | undefined, baseUrl?: string | null): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  if (!baseUrl) return undefined;
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

/** Resultat des de la perspectiva del jugador 1: 1, 0.5 o 0; null si encara no es pot saber. */
export function resultFor(p1: PayloadInput['participants'][number], p2: PayloadInput['participants'][number]): 1 | 0.5 | 0 | null {
  const byOutcome = (o: string | null): 1 | 0.5 | 0 | null =>
    o === 'win' ? 1 : o === 'draw' ? 0.5 : o === 'loss' || o === 'forfeit' ? 0 : null;
  const fromOutcome = byOutcome(p1.outcome);
  if (fromOutcome !== null) return fromOutcome;
  if (p1.rank != null && p2.rank != null) return p1.rank < p2.rank ? 1 : p1.rank === p2.rank ? 0.5 : 0;
  return null;
}

export function composePayload(input: PayloadInput) {
  const { tournament, extra, baseUrl } = input;
  const roundNumberById = new Map(input.rounds.map((r) => [r.id, r.number]));
  const keyByQuestionId = new Map(input.questions.map((q) => [q.id, q.key]));
  const questionKeys = new Set(input.questions.map((q) => q.key));
  const hasQuestion = (key: string) => questionKeys.has(key);

  // participantId → { key → resposta } i matchId → { key → resposta } (preguntes de partida)
  type Answer = PayloadInput['answers'][number];
  const byParticipant = new Map<string, Map<string, Answer>>();
  const byMatch = new Map<string, Map<string, Answer>>();
  for (const a of input.answers) {
    const key = keyByQuestionId.get(a.questionId);
    if (!key) continue;
    const bucket = a.participantId ? byParticipant : byMatch;
    const id = a.participantId ?? a.matchId;
    if (!bucket.has(id)) bucket.set(id, new Map());
    bucket.get(id)!.set(key, a);
  }

  const extraQuestions = input.questions.filter((q) => !q.isBuiltin && !BUILTIN_KEYS.has(q.key));
  const answerValue = (q: PayloadInput['questions'][number], a: Answer | undefined): unknown => {
    if (!a) return undefined;
    if (q.type === 'image') return publicUrl(a.imageUrl, baseUrl);
    if (q.type === 'wordvalue') {
      if (!a.textValue && a.numberValue == null) return undefined;
      return { text: a.textValue ?? null, punts: a.numberValue ?? null };
    }
    if (q.answerType === 'number') return a.numberValue ?? undefined;
    return a.textValue ?? undefined;
  };

  const participants = input.entries.map((e) => ({
    id: e.id,
    nom: e.displayName,
    ...(e.barrufNumero != null ? { numero: e.barrufNumero } : {}),
  }));

  let partidesOmeses = 0;
  const partides: Record<string, unknown>[] = [];

  for (const match of input.matches) {
    const ronda = roundNumberById.get(match.roundId);
    if (ronda === undefined) continue;

    const parts = input.participants.filter((p) => p.matchId === match.id).sort((a, b) => a.seat - b.seat);

    if (parts.length === 1) {
      partides.push({ ronda, jugador_1: parts[0].entryId, jugador_2: null });
      continue;
    }
    if (parts.length !== 2) {
      if (parts.length > 2) partidesOmeses++;
      continue;
    }

    const [p1, p2] = parts;
    const partida: Record<string, unknown> = { ronda, jugador_1: p1.entryId, jugador_2: p2.entryId };

    if (p1.score != null && p2.score != null) {
      partida.punts_1 = p1.score;
      partida.punts_2 = p2.score;
    } else {
      // Sense puntuació: si el resultat és conegut (victòria, taules, derrota), s'envia igualment.
      const resultat = resultFor(p1, p2);
      if (resultat === null) continue; // encara no jugada
      partida.resultat_1 = resultat;
    }

    const answer = (p: (typeof parts)[number], key: string) => byParticipant.get(p.id)?.get(key);

    if (hasQuestion('bingos')) {
      const b1 = answer(p1, 'bingos')?.numberValue;
      const b2 = answer(p2, 'bingos')?.numberValue;
      if (b1 != null) partida.scrabbles_1 = b1;
      if (b2 != null) partida.scrabbles_2 = b2;
    }
    if (hasQuestion('best_word')) {
      const w1 = answer(p1, 'best_word');
      const w2 = answer(p2, 'best_word');
      if (w1?.textValue) { partida.mot_1 = w1.textValue; if (w1.numberValue != null) partida.punts_mot_1 = w1.numberValue; }
      if (w2?.textValue) { partida.mot_2 = w2.textValue; if (w2.numberValue != null) partida.punts_mot_2 = w2.numberValue; }
    }
    if (hasQuestion('best_letter_word')) {
      const w1 = answer(p1, 'best_letter_word');
      const w2 = answer(p2, 'best_letter_word');
      if (w1?.textValue) { partida.mot_lletra_1 = w1.textValue; if (w1.numberValue != null) partida.punts_lletra_1 = w1.numberValue; }
      if (w2?.textValue) { partida.mot_lletra_2 = w2.textValue; if (w2.numberValue != null) partida.punts_lletra_2 = w2.numberValue; }
    }

    const dades: Record<string, unknown> = {};
    if (match.tableNumber != null) dades.taula = match.tableNumber;
    if (match.location) dades.lloc = match.location;
    if (match.comments) dades.comentaris = match.comments;
    const full = publicUrl(byMatch.get(match.id)?.get('sheet_image')?.imageUrl, baseUrl);
    if (hasQuestion('sheet_image') && full) dades.full = full;
    const tauler = publicUrl(byMatch.get(match.id)?.get('board_image')?.imageUrl, baseUrl);
    if (hasQuestion('board_image') && tauler) dades.tauler = tauler;

    // Preguntes que afegeix l'admin: `dades.preguntes`, per etiqueta.
    const preguntes: Record<string, unknown> = {};
    for (const q of extraQuestions) {
      if (q.scope === 'participant') {
        const v1 = answerValue(q, answer(p1, q.key));
        const v2 = answerValue(q, answer(p2, q.key));
        if (v1 !== undefined || v2 !== undefined) preguntes[q.label] = { jugador_1: v1 ?? null, jugador_2: v2 ?? null };
      } else {
        const v = answerValue(q, byMatch.get(match.id)?.get(q.key));
        if (v !== undefined) preguntes[q.label] = v;
      }
    }
    if (Object.keys(preguntes).length > 0) dades.preguntes = preguntes;

    // `dades` és lliure però acotat: primer es descarten les preguntes extra, després es retalla el comentari.
    if (JSON.stringify(dades).length > DADES_MAX_CHARS) delete dades.preguntes;
    if (JSON.stringify(dades).length > DADES_MAX_CHARS && typeof dades.comentaris === 'string') {
      const sense = JSON.stringify({ ...dades, comentaris: '' }).length;
      dades.comentaris = dades.comentaris.slice(0, Math.max(0, DADES_MAX_CHARS - sense));
    }
    if (Object.keys(dades).length > 0) partida.dades = dades;

    partides.push(partida);
  }

  // Dades lliures del campionat: només el que existeix.
  const campionatDades: Record<string, string> = {};
  const afegeix = (clau: string, valor: string | null | undefined) => {
    const v = valor?.trim();
    if (v) campionatDades[clau] = v.slice(0, DADES_MAX_CHARS);
  };
  afegeix('lloc', tournament.location);
  afegeix('data_inici', tournament.startDate);
  afegeix('data_fi', tournament.endDate);
  afegeix('informacio', tournament.info);

  return {
    payload: {
      id_extern: tournament.slug,
      campionat: {
        nom: tournament.name,
        data: extra.data,
        ...(extra.organitzador ? { organitzador: extra.organitzador } : {}),
        ...(extra.clubOrganitzador ? { club_organitzador: extra.clubOrganitzador } : {}),
        ...(input.plannedRounds !== undefined ? { rondes_previstes: input.plannedRounds } : {}),
        acabat: tournament.status === 'finished',
        ...(Object.keys(campionatDades).length > 0 ? { dades: campionatDades } : {}),
      },
      participants,
      partides,
    },
    partidesOmeses,
  };
}
