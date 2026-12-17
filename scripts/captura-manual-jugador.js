/**
 * Genera les captures i animacions del manual de jugadors (/manual-jugador),
 * en format mòbil, a public/manual/jugador-*.
 *
 * Igual que captura-manual.js: aplicació en producció amb una BD BUIDA
 * (crea el campionat de demostració pel seu compte), Playwright i ffmpeg.
 *
 *   MANUAL_PASS=demo1234 node scripts/captura-manual-jugador.js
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
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-jug-'));
const MOBIL = { width: 390, height: 780 };
const ELL = 'Aina Oliver'; // el jugador de la demostració
const CONTRINCANT = 'Llorenç Moll';

const JUGADORS = [
  'Maria Ferrer', 'Joan Pons', 'Catalina Mas', 'Pere Roig', 'Antònia Vidal', 'Biel Serra',
  'Margalida Colom', 'Toni Garcia', ELL, 'Miquel Bauzà', 'Francina Alzina', CONTRINCANT,
];

/** Cercle que simula el dit/ratolí als vídeos (vegeu captura-manual.js). */
const CURSOR = `(() => {
  if (window.__cursor) return; window.__cursor = 1;
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:rgba(234,88,12,.3);border:2px solid #ea580c;transition:transform .12s;left:-60px;top:-60px';
  addEventListener('DOMContentLoaded', () => document.documentElement.appendChild(d));
  addEventListener('mousemove', e => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; }, true);
  addEventListener('mousedown', () => { d.style.transform = 'scale(.55)'; }, true);
  addEventListener('mouseup', () => { d.style.transform = 'scale(1)'; }, true);
})();`;

const pausa = (p, ms = 900) => p.waitForTimeout(ms);

async function mou(p, loc) {
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
  await pausa(p, 250);
}
async function clic(p, loc) {
  await mou(p, loc);
  await loc.click();
}
async function shot(p, nom) {
  const amaga = (v) => p.evaluate((x) => {
    const d = document.querySelector('html > div[style*="2147483647"]');
    if (d) d.style.display = x ? 'none' : '';
  }, v);
  await amaga(true);
  await p.screenshot({ path: path.join(OUT, `jugador-${nom}.png`) });
  await amaga(false);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const estatJugador = path.join(TMP, 'jugador.json');

  // ── Preparació (administrador, escriptori): ronda 1 en curs i ronda 2 en esborrany ──
  const adm = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const a = await adm.newPage();
  await a.goto(BASE + '/login');
  await a.locator('input').first().fill(USER);
  await a.locator('input[type=password]').fill(PASS);
  await a.getByRole('button', { name: 'Entrar' }).click();
  await a.waitForURL(BASE + '/');
  await a.getByRole('button', { name: '+ Nou campionat' }).click();
  await a.locator('input').last().fill('Campionat Demo');
  await a.getByRole('button', { name: 'Crear', exact: true }).click();
  await a.waitForURL(/\/campionat\//);
  const id = a.url().split('/campionat/')[1].split('/')[0];
  const C = `${BASE}/campionat/${id}`;
  for (const nom of JUGADORS) {
    const r = await a.request.post(`${BASE}/api/tournaments/${id}/entries`, { data: { displayName: nom } });
    if (!r.ok()) throw new Error(`No s'ha pogut afegir ${nom}: ${r.status()}`);
  }
  await a.goto(C + '/fases');
  await a.getByRole('button', { name: '+ Nova fase' }).first().click();
  await a.getByPlaceholder('ex. Fase de grups').fill('Fase suïssa');
  await a.getByLabel('Ronda inicial').fill('1');
  await a.getByLabel('Ronda final').fill('4');
  await a.getByRole('button', { name: 'Crear fase' }).click();
  await pausa(a, 1500);
  await a.goto(C + '/rondes');
  await a.getByRole('button', { name: '+ Ronda 1' }).click();
  await a.getByRole('button', { name: 'Crear ronda 1' }).last().click();
  await a.waitForURL(/\/rondes\/.+/);
  await a.getByRole('button', { name: 'Generar aparellaments' }).first().click();
  await a.waitForFunction(() => {
    const bs = [...document.querySelectorAll('.fixed button')].filter((x) => x.textContent.includes('Generar'));
    return bs.length && !bs[0].disabled;
  }, null, { timeout: 20000 });
  await a.locator('.fixed').getByRole('button', { name: 'Generar aparellaments' }).click();
  await a.getByRole('button', { name: 'Publica la ronda' }).click();
  await a.getByText('En curs').first().waitFor();
  await a.goto(C + '/rondes');
  await a.getByRole('button', { name: '+ Ronda 2' }).click();
  await a.getByRole('button', { name: 'Crear ronda 2' }).last().click();
  await a.waitForURL(/\/rondes\/.+/);
  await adm.close();

  // ── Jugador (mòbil, sense compte) ───────────────────────────────────────────
  async function clip(nom, fn, { desaEstat = false } = {}) {
    const c = await browser.newContext({
      viewport: MOBIL, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
      storageState: fs.existsSync(estatJugador) ? estatJugador : undefined,
      recordVideo: { dir: path.join(TMP, 'v-' + nom), size: MOBIL },
    });
    await c.addInitScript(CURSOR);
    const pg = await c.newPage();
    await fn(pg);
    await pausa(pg, 1200);
    if (desaEstat) await c.storageState({ path: estatJugador });
    const v = pg.video();
    await c.close();
    const src = await v.path();
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-an', '-vf', 'fps=15',
      '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '38', path.join(OUT, `jugador-${nom}.webm`)]);
    console.log('clip', nom);
  }

  // 1. Dir qui ets
  await clip('identificar', async (p) => {
    await p.goto(C);
    await p.waitForLoadState('networkidle');
    await pausa(p, 900);
    await p.getByLabel('El teu nom').selectOption({ label: ELL });
    await pausa(p, 700);
    await clic(p, p.getByRole('button', { name: 'Sóc jo' }));
    await p.getByText('Jugaràs la ronda 2?').waitFor();
    await pausa(p, 900);
  }, { desaEstat: true });

  // 2. Confirmar assistència a la pantalla principal
  await clip('assistencia', async (p) => {
    await p.goto(C);
    await p.waitForLoadState('networkidle');
    await pausa(p, 1000);
    await shot(p, 'presencia');
    await clic(p, p.getByRole('button', { name: 'Hi seré', exact: true }));
    await p.getByText('Has confirmat que jugues.').waitFor();
    await pausa(p, 900);
    await shot(p, 'inici');
  });

  // 3. La meva taula
  const q = await browser.newContext({ viewport: MOBIL, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: estatJugador });
  const m = await q.newPage();
  await m.goto(C + '/rondes');
  await m.locator('a[href*="/rondes/"]').first().click();
  await m.waitForLoadState('networkidle');
  await pausa(m, 700);
  await shot(m, 'ronda');
  await q.close();

  // 4. Enviar el resultat (inclou «Continueu a la ronda 2?»)
  await clip('resultat', async (p) => {
    await p.goto(C + '/rondes');
    await p.waitForLoadState('networkidle');
    await pausa(p, 700);
    await clic(p, p.locator('a[href*="/rondes/"]').first());
    await p.waitForLoadState('networkidle');
    await pausa(p, 900);
    await clic(p, p.locator('a[href*="/partida/"]', { hasText: ELL }));
    await p.waitForLoadState('networkidle');
    await pausa(p, 900);
    for (let pas = 0; pas < 9; pas++) {
      const ins = p.locator('main input:visible:not([type=file])');
      const n = await ins.count();
      for (let k = 0; k < n; k++) {
        await ins.nth(k).fill(k === 0 ? '382' : '341').catch(() => {});
        await pausa(p, 250);
      }
      if (await p.getByText('Continueu a la ronda').count()) {
        await pausa(p, 600);
        await shot(p, 'continuar');
        await pausa(p, 1000);
      }
      const seg = p.getByRole('button', { name: 'Següent' });
      if (await seg.count()) { await clic(p, seg); await pausa(p, 600); } else break;
    }
    await pausa(p, 600);
    await shot(p, 'confirmacio');
    await clic(p, p.getByRole('button', { name: 'Confirma el resultat' }));
    await pausa(p, 1800);
  });

  // 5. Classificació
  const k = await browser.newContext({ viewport: MOBIL, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: estatJugador });
  const cl = await k.newPage();
  await cl.goto(C + '/classificacio');
  await cl.waitForLoadState('networkidle');
  await shot(cl, 'classificacio');
  await k.close();

  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('Fet:', OUT);
}

main().catch((e) => { console.error(e); process.exit(1); });
