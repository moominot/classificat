/**
 * S'executa un cop en arrencar el servidor de Next. Hi viu el planificador de
 * l'enviament automàtic al BARRUF: un pas cada minut (`lib/barruf-sync.ts`).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // Un sol planificador per procés, encara que Next executi aquest mòdul més d'un cop.
  const g = globalThis as { __barrufScheduler?: ReturnType<typeof setInterval> };
  if (g.__barrufScheduler) return;

  const { runScheduledSends } = await import('./lib/barruf-sync');
  g.__barrufScheduler = setInterval(() => {
    runScheduledSends().catch((err) => console.error('Planificador del BARRUF:', err));
  }, 60_000);
}
