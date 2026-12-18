import Link from 'next/link';

type Estat = 'present' | 'absent' | 'pending';

/**
 * Per a qui gestiona: qui ha confirmat la ronda que espera sorteig. Es
 * renova sol amb l'AutoRefresh del campionat (uns 5 s), així que es veu en
 * directe com els jugadors marquen i desmarquen.
 */
export default function ConfirmacionsRonda({
  roundNumber,
  roundHref,
  jugadors,
}: {
  roundNumber: number;
  roundHref: string;
  jugadors: { id: string; name: string; status: Estat }[];
}) {
  const grups: { estat: Estat; titol: string; classe: string }[] = [
    { estat: 'present', titol: 'Hi seran', classe: 'bg-win-tint border-win text-win' },
    { estat: 'absent', titol: 'No hi seran', classe: 'bg-loss-tint border-loss text-loss line-through' },
    { estat: 'pending', titol: 'Pendents', classe: 'bg-surface border-border text-ink-3' },
  ];
  return (
    <div className="rounded-2xl border border-accent bg-accent-tint p-4 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display font-bold text-ink">Confirmacions de la ronda {roundNumber}</h3>
        <Link href={roundHref} className="text-xs text-accent-ink hover:underline">Fer el sorteig</Link>
      </div>
      {grups.map((g) => {
        const llista = jugadors.filter((j) => j.status === g.estat);
        return (
          <div key={g.estat} className="space-y-1">
            <div className="text-xs font-semibold text-ink-2">{g.titol} ({llista.length})</div>
            {llista.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {llista.map((j) => (
                  <span key={j.id} className={`rounded-lg border px-2 py-0.5 text-sm ${g.classe}`}>{j.name}</span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
