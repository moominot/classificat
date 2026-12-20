/**
 * Límit d'intents en memòria (finestra fixa). Serveix per a les rutes obertes
 * (sol·licitud de compte, invitacions, login). Amb una sola instància de
 * l'aplicació n'hi ha prou; es perd en reiniciar, que és acceptable.
 */

const finestres = new Map<string, { n: number; fins: number }>();

/** `true` si encara es pot (i compta l'intent); `false` si s'ha superat el límit. */
export function permet(clau: string, max: number, finestraMs: number): boolean {
  const ara = Date.now();
  // Neteja de tant en tant perquè el mapa no creixi sense límit.
  if (finestres.size > 5000) for (const [k, v] of finestres) if (v.fins < ara) finestres.delete(k);

  const f = finestres.get(clau);
  if (!f || f.fins < ara) {
    finestres.set(clau, { n: 1, fins: ara + finestraMs });
    return true;
  }
  if (f.n >= max) return false;
  f.n += 1;
  return true;
}

/** Clau del client: l'IP si el servidor intermediari la passa; si no, un únic cub («desconegut»). */
export function clauClient(req: Request): string {
  const xf = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return xf || req.headers.get('x-real-ip') || 'desconegut';
}

/**
 * Límit d'**errors** (p. ex. contrasenyes incorrectes): només compten els
 * intents fallits, i un èxit reinicia el comptador. `bloquejat()` no gasta res.
 */
const errors = new Map<string, { n: number; fins: number }>();

export function bloquejat(clau: string, max: number): boolean {
  const e = errors.get(clau);
  if (!e) return false;
  if (e.fins < Date.now()) { errors.delete(clau); return false; }
  return e.n >= max;
}

export function registraError(clau: string, finestraMs: number) {
  const ara = Date.now();
  if (errors.size > 5000) for (const [k, v] of errors) if (v.fins < ara) errors.delete(k);
  const e = errors.get(clau);
  if (!e || e.fins < ara) errors.set(clau, { n: 1, fins: ara + finestraMs });
  else e.n += 1;
}

export function netejaErrors(clau: string) {
  errors.delete(clau);
}

/** Només per a proves. */
export function reinicia() {
  finestres.clear();
  errors.clear();
}
