/**
 * Genera les captures (PNG) i les animacions (WebM) del manual de /manual.
 *
 * Fa servir una aplicació en marxa amb una base de dades BUIDA (crea el
 * campionat de demostració pel seu compte) i escriu a public/manual/.
 *
 *   # 1. Aplicació en producció (sense l'indicador de Next) amb dades buides:
 *   DATA_DIR=/tmp/demo SUPERADMIN_PASSWORD=demo1234 SESSION_SECRET=<32+ caràcters> \
 *     npx next build && npx next start -p 3100
 *
 *   # 2. En una altra terminal (cal Playwright i ffmpeg instal·lats):
 *   MANUAL_PASS=demo1234 node scripts/captura-manual.js
 *
 * Variables: BASE_URL (per defecte http://localhost:3100), MANUAL_USER
 * (per defecte «admin») i MANUAL_PASS (obligatòria).
 */
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://localhost:3100';
const USER = process.env.MANUAL_USER || 'admin';
const PASS = process.env.MANUAL_PASS;
if (!PASS) throw new Error('Cal MANUAL_PASS');

const OUT = path.join(__dirname, '..', 'public', 'manual');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-'));
const VIEW = { width: 1280, height: 800 }; // captures d'escriptori
const MOBIL = { width: 390, height: 780 }; // animacions: es fan servir des del mòbil de cadascú

const JUGADORS = [
  'Maria Ferrer', 'Joan Pons', 'Catalina Mas', 'Pere Roig', 'Antònia Vidal', 'Biel Serra',
  'Margalida Colom', 'Toni Garcia', 'Aina Oliver', 'Miquel Bauzà', 'Francina Alzina', 'Llorenç Moll',
];

/** Cercle que segueix el ratolí: sense ell, els vídeos no es poden seguir. */
const CURSOR = `(() => {
  if (window.__cursor) return; window.__cursor = 1;
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;background:rgba(234,88,12,.3);border:2px solid #ea580c;transition:transform .12s;left:-60px;top:-60px';
  addEventListener('DOMContentLoaded', () => document.documentElement.appendChild(d));
  addEventListener('mousemove', e => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; }, true);
  addEventListener('mousedown', () => { d.style.transform = 'scale(.55)'; }, true);
  addEventListener('mouseup', () => { d.style.transform = 'scale(1)'; }, true);
})();`;

const pausa = (p, ms = 900) => p.waitForTimeout(ms);

async function mou(p, loc) {
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 22 });
  await pausa(p, 250);
}
async function clic(p, loc) {
  await mou(p, loc);
  await loc.click();
}
/** Captura fixa: sense el cercle del cursor (només té sentit als vídeos). */
async function shot(p, nom, opts = {}) {
  const amaga = (v) => p.evaluate((x) => {
    const d = document.querySelector('body ~ div[style*="2147483647"], html > div[style*="2147483647"]');
    if (d) d.style.display = x ? 'none' : '';
  }, v);
  await amaga(true);
  await p.screenshot({ path: path.join(OUT, nom + '.png'), ...opts });
  await amaga(false);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const estat = path.join(TMP, 'estat.json');

  // ── Sessió ─────────────────────────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(BASE + '/login');
  await pausa(p, 400);
  await shot(p, 'login');
  await p.locator('input').first().fill(USER);
  await p.locator('input[type=password]').fill(PASS);
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.waitForURL(BASE + '/');
  await ctx.storageState({ path: estat });

  // ── Campionat nou ───────────────────────────────────────────────────────
  await p.getByRole('button', { name: '+ Nou campionat' }).click();
  await p.locator('input').last().fill('Campionat Demo');
  await pausa(p, 300);
  await shot(p, 'nou-campionat');
  await p.getByRole('button', { name: 'Crear', exact: true }).click();
  await p.waitForURL(/\/campionat\//);
  const id = p.url().split('/campionat/')[1].split('/')[0];
  const C = `${BASE}/campionat/${id}`;

  // ── Jugadors ────────────────────────────────────────────────────────────
  for (const nom of JUGADORS) {
    const r = await p.request.post(`${BASE}/api/tournaments/${id}/entries`, { data: { displayName: nom } });
    if (!r.ok()) throw new Error(`No s'ha pogut afegir ${nom}: ${r.status()}`);
  }
  await p.goto(C + '/jugadors');
  await p.waitForLoadState('networkidle');
  await shot(p, 'jugadors');

  // ── Fase ────────────────────────────────────────────────────────────────
  await p.goto(C + '/fases');
  await p.getByRole('button', { name: '+ Nova fase' }).first().click();
  await p.getByPlaceholder('ex. Fase de grups').fill('Fase suïssa');
  await p.getByLabel('Ronda inicial').fill('1');
  await p.getByLabel('Ronda final').fill('4');
  await pausa(p, 300);
  await shot(p, 'fase');
  await p.getByRole('button', { name: 'Crear fase' }).click();
  await pausa(p, 1500);
  await p.goto(C + '/rondes');
  await p.waitForLoadState('networkidle');

  // ── Clips ───────────────────────────────────────────────────────────────
  async function clip(nom, fn) {
    const c = await browser.newContext({
      viewport: MOBIL, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: estat,
      recordVideo: { dir: path.join(TMP, 'v-' + nom), size: MOBIL },
    });
    await c.addInitScript(CURSOR);
    const pg = await c.newPage();
    await fn(pg);
    await pausa(pg, 1200);
    const v = pg.video();
    await c.close();
    const src = await v.path();
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-an', '-vf', 'fps=15',
      '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '40', path.join(OUT, nom + '.webm')]);
    console.log('clip', nom);
  }

  // 1. Crear la ronda
  await clip('crear-ronda', async (pg) => {
    await pg.goto(C + '/rondes');
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 800);
    await clic(pg, pg.getByRole('button', { name: '+ Ronda 1' }));
    await pausa(pg, 700);
    await clic(pg, pg.getByRole('button', { name: 'Crear ronda 1' }).last());
    await pg.waitForURL(/\/rondes\/.+/);
    await pg.waitForLoadState('networkidle');
    await shot(pg, 'participants');
    await pausa(pg, 800);
  });
  await p.goto(C + '/rondes');
  const rondaUrl = await p.locator('a[href*="/rondes/"]').first().getAttribute('href');
  const R = BASE + rondaUrl;

  // 2. Entrades i sortides
  await clip('presencia', async (pg) => {
    await pg.goto(R);
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 800);
    for (const nom of ['Joan Pons', 'Pere Roig']) {
      await clic(pg, pg.locator('label', { hasText: nom }));
      await pausa(pg, 900);
    }
    await shot(pg, 'presencia');
    await pausa(pg, 800);
    for (const nom of ['Joan Pons', 'Pere Roig']) {
      await clic(pg, pg.locator('label', { hasText: nom }));
      await pausa(pg, 700);
    }
  });

  // 3. Sorteig
  await clip('sorteig', async (pg) => {
    await pg.goto(R);
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 800);
    await clic(pg, pg.getByRole('button', { name: 'Generar aparellaments' }).first());
    await pg.waitForFunction(() => {
      const bs = [...document.querySelectorAll('.fixed button')].filter((x) => x.textContent.includes('Generar'));
      return bs.length && !bs[0].disabled;
    }, null, { timeout: 20000 });
    await pausa(pg, 1200);
    await shot(pg, 'seeding');
    await pausa(pg, 1200);
    await clic(pg, pg.locator('.fixed').getByRole('button', { name: 'Generar aparellaments' }));
    await pg.getByRole('button', { name: 'Publica la ronda' }).waitFor();
    await pausa(pg, 900);
    await shot(pg, 'aparellaments');
    await pausa(pg, 1200);
  });

  // 4. Publicar
  await clip('publicar', async (pg) => {
    await pg.goto(R);
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 1200);
    await clic(pg, pg.getByRole('button', { name: 'Publica la ronda' }));
    await pg.getByText('En curs').first().waitFor();
    await pausa(pg, 900);
    await shot(pg, 'publicada');
    await pausa(pg, 1200);
  });

  // 5. Resultat d'una partida
  await clip('resultat', async (pg) => {
    await pg.goto(R);
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 800);
    await clic(pg, pg.locator('a[href*="/partida/"]').first());
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 900);
    await shot(pg, 'partida');
    for (let pas = 0; pas < 8; pas++) {
      const ins = pg.locator('main input:visible:not([type=file])');
      const n = await ins.count();
      for (let k = 0; k < n; k++) {
        await ins.nth(k).fill(k === 0 ? '382' : '341').catch(() => {});
        await pausa(pg, 250);
      }
      const seg = pg.getByRole('button', { name: 'Següent' });
      if (await seg.count()) { await clic(pg, seg); await pausa(pg, 600); } else break;
    }
    await shot(pg, 'confirma-resultat');
    await clic(pg, pg.getByRole('button', { name: 'Confirma el resultat' }));
    await pausa(pg, 1800);
  });

  // 6. Tancar la ronda
  await clip('tancar', async (pg) => {
    await pg.goto(R);
    await pg.waitForLoadState('networkidle');
    await pausa(pg, 1000);
    await clic(pg, pg.getByRole('button', { name: 'Tanca la ronda' }));
    await pg.getByText('Tancada').first().waitFor({ timeout: 10000 }).catch(() => {});
    await pausa(pg, 900);
    await shot(pg, 'tancada');
  });

  // ── Captures soltes ──────────────────────────────────────────────────────
  const c2 = await browser.newContext({ viewport: VIEW, storageState: estat });
  const q = await c2.newPage();
  await q.goto(C + '/classificacio');
  await q.waitForLoadState('networkidle');
  await shot(q, 'classificacio');
  await q.goto(C);
  await q.waitForLoadState('networkidle');
  await shot(q, 'inici');
  await q.goto(BASE + '/');
  await q.waitForLoadState('networkidle');
  await shot(q, 'campionats');
  await q.getByLabel('Menú del compte').click();
  await pausa(q, 500);
  await shot(q, 'menu-compte');
  await c2.close();

  // Mòbil: com ho veu un jugador (sense sessió) i com ho veu l'admin.
  const jug = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const m = await jug.newPage();
  await m.goto(C);
  await m.waitForLoadState('networkidle');
  await shot(m, 'mobil-jugador');
  await jug.close();
  const adm = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: estat });
  const a = await adm.newPage();
  await a.goto(R);
  await a.waitForLoadState('networkidle');
  await shot(a, 'mobil-admin');
  await adm.close();

  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('Fet:', OUT);
}

main().catch((e) => { console.error(e); process.exit(1); });
