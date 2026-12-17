import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { sqlite } from '@/db';
import { requireRole } from '@/lib/authz';
import { BACKUPS_DIR, DATA_DIR } from '@/lib/db-files';

export const dynamic = 'force-dynamic';

/**
 * Actualitzar l'aplicació des de la pròpia web (només superadmin).
 *
 * L'aplicació NO executa `git` ni `docker`: corre dins un contenidor sense
 * aquestes eines i no ha de tenir cap privilegi sobre el servidor. Només es
 * parla amb el servidor a través de fitxers a `DATA_DIR`:
 *
 *   actualitzar.flag      l'escriu l'aplicació per demanar l'actualització
 *   actualitzacio.json    l'escriu l'actualitzador del servidor (deploy/actualitzador.sh)
 *   actualitzacio.log     la sortida de `git pull` i `docker compose`
 *
 * L'actualitzador (una unitat systemd que vigila el fitxer senyal) llegeix el
 * senyal, l'esborra i fa `git pull && docker compose up -d --build`. Res del
 * que arriba per la web s'interpreta com a ordre: el senyal sempre és el mateix.
 * Vegeu docs/actualitzacio-servidor.md.
 */
const FLAG = path.join(DATA_DIR, 'actualitzar.flag');
const ESTAT = path.join(DATA_DIR, 'actualitzacio.json');
const LOG = path.join(DATA_DIR, 'actualitzacio.log');
const LINIES_LOG = 40;
const COPIES_A_CONSERVAR = 5;

interface EstatActualitzador {
  estat: 'en_curs' | 'fet' | 'error';
  inici?: string;
  final?: string;
  pas?: string;
}

function llegeixEstat(): EstatActualitzador | null {
  try {
    return JSON.parse(fs.readFileSync(ESTAT, 'utf8'));
  } catch {
    return null;
  }
}

function cuaDelLog(): string {
  try {
    return fs.readFileSync(LOG, 'utf8').split('\n').slice(-LINIES_LOG).join('\n').trimEnd();
  } catch {
    return '';
  }
}

/** Estat actual: si hi ha una petició pendent, l'estat de l'últim intent i el final del registre. */
export async function GET() {
  const guard = await requireRole('superadmin');
  if (guard.error) return guard.error;

  let demanatFaSegons: number | null = null;
  try {
    demanatFaSegons = Math.round((Date.now() - fs.statSync(FLAG).mtimeMs) / 1000);
  } catch {
    /* no hi ha senyal */
  }
  return NextResponse.json(
    { pendent: demanatFaSegons !== null, demanatFaSegons, actualitzador: llegeixEstat(), log: cuaDelLog() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/** Demana l'actualització: còpia de seguretat de la BD i fitxer senyal. */
export async function POST() {
  const guard = await requireRole('superadmin');
  if (guard.error) return guard.error;

  if (fs.existsSync(FLAG)) {
    return NextResponse.json({ error: "Ja hi ha una actualització demanada, esperant el servidor" }, { status: 409 });
  }
  if (llegeixEstat()?.estat === 'en_curs') {
    return NextResponse.json({ error: "Ja hi ha una actualització en curs" }, { status: 409 });
  }

  // Còpia consistent abans de tocar res (VACUUM INTO, com l'exportació).
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  const copia = path.join(BACKUPS_DIR, `abans-actualitzar-${stamp}.db`);
  try {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    sqlite.exec(`VACUUM INTO '${copia.replace(/'/g, "''")}'`);
    // No acumulem còpies: només les últimes.
    const velles = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => f.startsWith('abans-actualitzar-'))
      .sort()
      .slice(0, -COPIES_A_CONSERVAR);
    for (const f of velles) fs.rmSync(path.join(BACKUPS_DIR, f), { force: true });
  } catch (err) {
    console.error('[actualitzar] no s’ha pogut fer la còpia de seguretat:', err);
    return NextResponse.json({ error: "No s'ha pogut fer la còpia de seguretat; no s'ha demanat l'actualització" }, { status: 500 });
  }

  fs.writeFileSync(FLAG, `${new Date().toISOString()}\n`);
  return NextResponse.json({ ok: true, copia: path.basename(copia) }, { status: 202 });
}

/** Cancel·la una petició que el servidor encara no ha recollit. */
export async function DELETE() {
  const guard = await requireRole('superadmin');
  if (guard.error) return guard.error;
  fs.rmSync(FLAG, { force: true });
  return NextResponse.json({ ok: true });
}
