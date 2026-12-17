import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';
import path from 'path';
import { DATA_DIR, DB_PATH, applyPendingImport } from '../lib/db-files';
import fs from 'fs';
import { v4 as uuid } from 'uuid';
import { hashPassword } from '../lib/auth';
import { BUILTIN_TEMPLATES } from './builtin-templates';

// Determina la ruta de la base de dades
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Una importació demanada des de l'app s'aplica aquí, abans d'obrir la BD.
applyPendingImport();

export const sqlite = new Database(DB_PATH);

/**
 * Executa un pas d'inicialització i el reintenta si SQLite diu SQLITE_BUSY.
 *
 * Next carrega aquest mòdul en diversos workers alhora (sobretot durant el
 * build) i, amb una BD nova, tots volen canviar a WAL, migrar i sembrar a la
 * vegada. En alguns casos (canvi de `journal_mode`, una transacció que passa
 * de llegir a escriure) SQLite retorna SQLITE_BUSY a l'instant, sense
 * respectar `busy_timeout`. Tots aquests passos són idempotents, així que
 * n'hi ha prou d'esperar una mica i tornar-ho a provar.
 */
function ambReintents<T>(pas: () => T): T {
  for (let intent = 1; ; intent++) {
    try {
      return pas();
    } catch (err) {
      const e = err as { message?: string; code?: string; cause?: { message?: string; code?: string } };
      const motiu = `${e?.message} ${e?.cause?.message ?? ''}`;
      const ocupada = e?.code === 'SQLITE_BUSY' || e?.cause?.code === 'SQLITE_BUSY' || /database is locked/i.test(motiu);
      if (!ocupada || intent >= 10) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * intent);
    }
  }
}

// busy_timeout va PRIMER: `journal_mode = WAL` també necessita el bloqueig i, si
// una altra connexió (p. ex. els workers del build de Next) l'hi guanya, falla
// a l'instant amb SQLITE_BUSY si encara no hi ha timeout.
sqlite.pragma('busy_timeout = 5000');
ambReintents(() => sqlite.pragma('journal_mode = WAL'));
sqlite.pragma('foreign_keys = ON');
// Next.js compila aquest mòdul en bundles separats (rutes d'API vs.
// renderitzat SSR), cadascun amb la seva pròpia connexió SQLite. Sense
// busy_timeout, dues connexions que escriuen gairebé alhora es donen
// SQLITE_BUSY a l'instant en lloc d'esperar-se.

export const db = drizzle(sqlite, { schema });
export type DB = typeof db;

// ─── Migracions ───────────────────────────────────────────────────────────────
// Versionades amb drizzle-kit (`npx drizzle-kit generate`), no SQL imperatiu.
// Substitueix els CREATE TABLE IF NOT EXISTS i els ALTER TABLE condicionals que
// hi havia aquí: eren la font de les migracions trencades (docs/pla-rols.md §10.2).

// Next compila aquest mòdul en diversos bundles i tots s'inicialitzen alhora,
// de manera que dues instàncies poden migrar i sembrar al mateix temps. Tot el
// que hi ha aquí sota ha de ser **idempotent i tolerant a curses**: és el
// mateix problema que va trencar les migracions de fases abans del redisseny.
try {
  ambReintents(() => migrate(db, { migrationsFolder: path.join(process.cwd(), 'db/migrations') }));
} catch (err) {
  // Una altra instància ha aplicat la mateixa migració mentrestant. Drizzle
  // embolcalla l'error d'SQLite: el motiu és a `cause`, no al missatge.
  const motiu = `${(err as Error)?.message} ${((err as Error)?.cause as Error | undefined)?.message ?? ''}`;
  if (!/already exists|duplicate column/i.test(motiu)) throw err;
}

// ─── Sembra ───────────────────────────────────────────────────────────────────

ambReintents(seedBuiltinTemplates);
ambReintents(seedSuperadmin);

/**
 * Les plantilles de sèrie, sempre al dia: l'id és fix i un canvi al codi
 * s'hi aplica en arrencar. Les competicions ja creades no en depenen: se'n
 * copien. (Els antics perfils de joc, `game_profiles`, ja no se sembren.)
 */
function seedBuiltinTemplates() {
  const upsert = sqlite.prepare(
    `INSERT INTO tournament_templates (id, name, owner_id, is_builtin, config) VALUES (?, ?, NULL, 1, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, config = excluded.config`
  );
  for (const template of BUILTIN_TEMPLATES) {
    upsert.run(template.id, template.name, JSON.stringify(template.config));
  }
}

/**
 * Crea el primer superadmin a partir de SUPERADMIN_PASSWORD. Només si encara
 * no hi ha cap compte, per no xafar-ne cap de creat després.
 */
function seedSuperadmin() {
  const password = process.env.SUPERADMIN_PASSWORD ?? process.env.DIRECTOR_PASSWORD;
  if (!password) return;

  const personId = uuid();

  // En una sola transacció, i amb OR IGNORE al compte: si dues instàncies hi
  // arriben alhora, la segona no fa res en lloc de petar amb UNIQUE.
  sqlite.transaction(() => {
    const { c } = sqlite.prepare('SELECT count(*) c FROM accounts').get() as { c: number };
    if (c > 0) return;

    sqlite.prepare('INSERT INTO people (id, display_name) VALUES (?, ?)').run(personId, 'Superadmin');
    sqlite
      .prepare(
        'INSERT OR IGNORE INTO accounts (id, person_id, username, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)'
      )
      .run(uuid(), personId, 'admin', hashPassword(password), 'superadmin');
  })();
}
