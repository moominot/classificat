import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { and, eq } from 'drizzle-orm';
import Anthropic from '@anthropic-ai/sdk';
import { db } from '@/db';
import { matchParticipants, matches, questionDefinitions, rounds } from '@/db/schema';
import { BOARD_PREMIUMS, checkBoardGrid, normalitzaGrid, TILE_DISTRIBUTION, type BoardCheck } from '@/lib/scrabble-tiles';
import { getAiModel, getAnthropicKey } from '@/lib/settings';
import { reserveAiUse } from '@/lib/ai-limit';
import { canManageTournament, canReportResult, getViewer } from '@/lib/authz';

/**
 * El que Claude llegeix del full, **per participant** i per clau de pregunta
 * (només les marcades com a «que Claude la busqui» a Preguntes).
 */
export type OcrParticipantFields = Record<string, { text: string | null; number: number | null }>;

type AiQuestion = typeof questionDefinitions.$inferSelect;

/** Pistes sobre on és cada dada al full "Scrabble Pòrtol"; les preguntes pròpies es busquen pel seu text. */
const SHEET_HINTS: Record<string, string> = {
  score: 'la "PUNTUACIÓ FINAL" de la seva columna (NO el darrer Subtotal)',
  bingos: 'el "Total scrabbles" de la seva columna (els scrabbles/bingos són les puntuacions encerclades a la columna "Punts")',
  best_word: 'a "Millor jugada:" la paraula (en majúscules) i la puntuació numèrica que hi ha al costat',
};

const CLAUDE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
type ClaudeImageType = (typeof CLAUDE_IMAGE_TYPES)[number];

function detectMimeType(buf: Buffer): ClaudeImageType {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

/**
 * Els models 5.5 raonen per defecte (el pensament compta dins `max_tokens`):
 * es baixa l'esforç i es dona marge perquè la resposta JSON no quedi tallada.
 * Sonnet 4.6 no pensa si no se li demana.
 */
function modelParams(model: string): { max_tokens: number; output_config?: { effort: 'low' } } {
  return model.includes('-5-5')
    ? { max_tokens: 8192, output_config: { effort: 'low' } }
    : { max_tokens: 1024 };
}

function emptyFields(count: number): OcrParticipantFields[] {
  return Array.from({ length: count }, () => ({}));
}

/** Format del JSON que es demana per a una pregunta, segons el seu tipus. */
function formatHint(q: AiQuestion): string {
  if (q.type === 'wordvalue') return '{"text":"PARAULA","number":98}';
  return q.answerType === 'number' ? '123' : '"text"';
}

async function extractWithClaude(
  buffer: Buffer,
  mimeType: ClaudeImageType,
  names: string[],
  questions: AiQuestion[]
): Promise<OcrParticipantFields[]> {
  const apiKey = await getAnthropicKey();
  if (!apiKey) throw new Error('Falta la clau de l\'API d\'Anthropic (Servidor o ANTHROPIC_API_KEY)');
  const client = new Anthropic({ apiKey });
  const model = await getAiModel();
  const params = modelParams(model);

  const dades = questions
    .map((q) => `- "${q.key}" (${q.label}): ${SHEET_HINTS[q.key] ?? `el que hi hagi al full sobre "${q.label}" per a aquest jugador`}. Format: ${formatHint(q)}`)
    .join('\n');
  const exemple = questions.map((q) => `"${q.key}":${formatHint(q)}`).join(',');

  const prompt = `Ets un assistent d'extracció de dades de fulls de puntuació de Scrabble en català (full "Scrabble Pòrtol").

Els jugadors d'aquesta partida són: ${names.map((n, i) => `${i + 1}. "${n}"`).join(', ')}.
L'ordre de les columnes al full es decideix per sorteig, de manera que qualsevol jugador pot estar a qualsevol costat. Llegeix els noms escrits al full per saber qui és a cada columna.

ESTRUCTURA DEL FULL:
- Una meitat per jugador, amb el seu nom a la capçalera
- Cada meitat té columnes: Jugada | Punts | Subtotal (fins a 22 files numerades al centre)
- Sota la taula: "Punts fixtes faristol" i "Penalització temps excedit"
- Fila destacada en negreta: "PUNTUACIÓ FINAL"
- Sota PUNTUACIÓ FINAL: "Millor jugada:" (paraula i puntuació al costat)
- Última fila: "Total scrabbles" (nombre de bingos)

DADES A EXTREURE, per a cada jugador (identifica la seva columna llegint els noms escrits):
${dades}

Si una dada és il·legible o buida, retorna null. Respon ÚNICAMENT amb el JSON, sense cap text addicional.

Format esperat: una llista amb un objecte per jugador, **en el mateix ordre que t'he donat els noms**:
{"participants":[{${exemple}}]}`;

  const message = await client.messages.create({
    model,
    ...params,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: mimeType, data: buffer.toString('base64') },
          },
          { type: 'text', text: prompt },
        ],
      },
    ],
  });

  const text = message.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text ?? '';
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return emptyFields(names.length);

  const parsed = JSON.parse(json);
  const rows: unknown[] = Array.isArray(parsed?.participants) ? parsed.participants : [];

  return names.map((_, i) => {
    const row = (rows[i] ?? {}) as Record<string, unknown>;
    const fields: OcrParticipantFields = {};
    for (const q of questions) {
      const raw = row[q.key];
      if (q.type === 'wordvalue') {
        const obj = (raw ?? {}) as Record<string, unknown>;
        fields[q.key] = { text: toStr(obj.text, true), number: toInt(obj.number) };
      } else if (q.answerType === 'number') {
        fields[q.key] = { text: null, number: toInt(raw) };
      } else {
        fields[q.key] = { text: toStr(raw), number: null };
      }
    }
    return fields;
  });
}

/**
 * Compta les fitxes de cada lletra d'una foto del tauler i les compara amb la
 * distribució oficial (lib/scrabble-tiles.ts).
 */
async function checkBoardWithClaude(buffer: Buffer, mimeType: ClaudeImageType): Promise<BoardCheck | null> {
  const apiKey = await getAnthropicKey();
  if (!apiKey) throw new Error('Falta la clau de l\'API d\'Anthropic (Servidor o ANTHROPIC_API_KEY)');
  const client = new Anthropic({ apiKey });
  const model = await getAiModel();
  const params = modelParams(model);
  const lletres = Object.keys(TILE_DISTRIBUTION).filter((k) => k !== '?').join(', ');

  const mapa = BOARD_PREMIUMS.map((f, i) => `fila ${String(i + 1).padStart(2, ' ')}: ${f}`).join('\n');

  const prompt = `Ets un assistent que transcriu un tauler d'Scrabble en català a partir d'una foto.

EL TAULER és una quadrícula de 15 files × 15 columnes. Les caselles buides tenen colors de premi:
- vermell = triple paraula (T), rosa = doble paraula (D), blau fosc = triple lletra (t), blau clar = doble lletra (d), la casella central porta una estrella (*), i les altres són del color base del tauler (.).
Mapa oficial d'aquestes caselles (fila 1 = dalt; el mapa és simètric):
${mapa}

LES FITXES són peces de color crema/fusta amb una lletra gran i un petit número de punts a la cantonada. Una fitxa tapa el color de la casella on és. Una casella de color SENSE peça crema és BUIDA; una casella de color AMB una peça crema és una fitxa.

PROCEDIMENT:
1. Localitza la graella 15×15 dins la foto (les quatre cantonades). Si es veu girada o amb perspectiva, endreça-la mentalment: la casella estrella és la fila 8, columna 8. Fes servir el mapa de premis per situar-te.
2. Llegeix fila per fila (de dalt a baix), i dins de cada fila de columna 1 a 15. Comprova que cada fila té exactament 15 caselles.
3. Ignora les fitxes dels faristols i fora del tauler.

A CADA CASELLA escriu:
- "" (cadena buida) si no hi ha cap fitxa,
- la lletra de la fitxa en majúscules: ${lletres}. Compte: "L·L" i "NY" són UNA sola fitxa cadascuna, "Ç" és pròpia, i K, W i Y no existeixen,
- "?" si la fitxa és un escarràs (fitxa en blanc: porta una lletra però NO porta número de punts).

Si una fitxa és il·legible o dubtosa, escriu la lletra més probable i digues-ho a "note"; no deixis buida una casella que té fitxa.

Respon ÚNICAMENT amb el JSON, sense cap text addicional: exactament 15 files de 15 caselles.
{"grid":[["","","H",...15 caselles],...15 files],"note":"observacions o null"}`;

  const message = await client.messages.create({
    model,
    ...params,
    max_tokens: Math.max(params.max_tokens, 4096),
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mimeType, data: buffer.toString('base64') } },
          { type: 'text', text: prompt },
        ],
      },
    ],
  });

  const text = message.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text ?? '';
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  const parsed = JSON.parse(json);
  if (!Array.isArray(parsed?.grid)) return null;
  return checkBoardGrid(normalitzaGrid(parsed.grid), toStr(parsed.note));
}

function toInt(value: unknown): number | null {
  const n = parseInt(String(value));
  return isNaN(n) ? null : n;
}

function toStr(value: unknown, upper = false): string | null {
  if (value == null || value === 'null' || value === '') return null;
  return upper ? String(value).toUpperCase() : String(value);
}

/**
 * POST — Puja la foto d'un full de puntuació o d'un tauler.
 *
 * Hi pot pujar qui podria enviar el resultat d'aquesta partida: els mateixos
 * jugadors mentre la ronda és oberta, i l'admin sempre (§15.6).
 */
export async function POST(req: Request) {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Cal multipart/form-data' }, { status: 400 });
  }

  const file = formData.get('file') as File | null;
  const matchId = formData.get('matchId') as string | null;
  const names = String(formData.get('names') ?? '')
    .split('|')
    .map((n) => n.trim())
    .filter(Boolean);
  const kind = (formData.get('kind') as string | null) === 'board' ? 'board' : 'sheet';

  if (!file) return NextResponse.json({ error: 'Cal un fitxer' }, { status: 400 });
  if (!matchId) return NextResponse.json({ error: 'Cal matchId' }, { status: 400 });
  if (!file.type.startsWith('image/')) {
    return NextResponse.json({ error: 'El fitxer ha de ser una imatge' }, { status: 400 });
  }

  const [row] = await db
    .select({ tournamentId: rounds.tournamentId, roundStatus: rounds.status })
    .from(matches)
    .innerJoin(rounds, eq(rounds.id, matches.roundId))
    .where(eq(matches.id, matchId));
  if (!row) return NextResponse.json({ error: 'Partida no trobada' }, { status: 404 });

  const participants = await db
    .select({ entryId: matchParticipants.entryId })
    .from(matchParticipants)
    .where(eq(matchParticipants.matchId, matchId));

  const viewer = await getViewer(row.tournamentId);
  const managesTournament = viewer.account
    ? await canManageTournament(viewer.account, row.tournamentId)
    : false;

  const allowed = canReportResult(viewer, {
    participantEntryIds: participants.map((p) => p.entryId),
    roundIsOpen: row.roundStatus === 'open',
    managesTournament,
  });
  if (!allowed) {
    return NextResponse.json({ error: 'No pots pujar imatges d\'aquesta partida' }, { status: 403 });
  }

  const folder = kind === 'board' ? 'board-photos' : 'score-sheets';
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', folder);
  fs.mkdirSync(uploadDir, { recursive: true });

  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = detectMimeType(buffer);
  const extension: Record<ClaudeImageType, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
  };
  const filename = `${matchId}-${Date.now()}.${extension[mimeType]}`;
  fs.writeFileSync(path.join(uploadDir, filename), buffer);

  const url = `/uploads/${folder}/${filename}`;

  // La foto del tauler: es desa i, si l'admin ho té activat a Preguntes
  // (pregunta «Foto del tauler»), Claude en compta les fitxes i les compara
  // amb la distribució oficial.
  if (kind === 'board') {
    const [boardQuestion] = await db
      .select({ aiRead: questionDefinitions.aiRead })
      .from(questionDefinitions)
      .where(and(eq(questionDefinitions.tournamentId, row.tournamentId), eq(questionDefinitions.key, 'board_image')));
    let board: BoardCheck | null = null;
    let aiNotice: string | null = null;
    if (boardQuestion?.aiRead) {
      const gate = managesTournament ? ({ ok: true } as const) : await reserveAiUse(matchId, 'board');
      if (!gate.ok) {
        aiNotice = gate.reason;
      } else {
        try {
          board = await checkBoardWithClaude(buffer, mimeType);
        } catch (err) {
          console.error('Claude board check error:', err);
        }
      }
    }
    return NextResponse.json({ url, participants: emptyFields(participants.length), board, aiNotice }, { status: 201 });
  }

  // Només es llegeix el que l'admin ha marcat a Preguntes («que Claude la busqui»).
  const aiQuestions = (
    await db
      .select()
      .from(questionDefinitions)
      .where(and(eq(questionDefinitions.tournamentId, row.tournamentId), eq(questionDefinitions.aiRead, true)))
  ).filter((q) => q.scope === 'participant' && q.type !== 'image');

  let fields = emptyFields(names.length || participants.length);
  let aiNotice: string | null = null;
  if (names.length > 0 && aiQuestions.length > 0) {
    const gate = managesTournament ? ({ ok: true } as const) : await reserveAiUse(matchId, 'sheet');
    if (!gate.ok) {
      aiNotice = gate.reason;
    } else {
      try {
        fields = await extractWithClaude(buffer, mimeType, names, aiQuestions);
      } catch (err) {
        console.error('Claude OCR error:', err);
      }
    }
  }

  return NextResponse.json({ url, participants: fields, aiNotice }, { status: 201 });
}
