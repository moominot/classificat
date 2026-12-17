import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentAccount } from '@/lib/authz';
import { MANUAL, type Media } from './contingut';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Manual d’administrador — Classificat' };

/** Manual d'administrador: només per a admin i superadmin. */
export default async function ManualPage() {
  const account = await getCurrentAccount();
  if (!account) redirect('/login');
  if (account.role !== 'admin' && account.role !== 'superadmin') redirect('/');

  return (
    <div className="lg:flex lg:gap-10">
      <aside className="lg:w-48 lg:flex-shrink-0 lg:sticky lg:top-16 lg:self-start mb-6">
        <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-2">Manual</p>
        <nav className="flex flex-wrap gap-x-4 gap-y-1 lg:block lg:space-y-1">
          {MANUAL.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="block text-sm text-ink-2 hover:text-accent-ink py-1">
              {s.titol}
            </a>
          ))}
        </nav>
      </aside>

      <article className="min-w-0 flex-1 max-w-3xl space-y-12">
        <header>
          <h1 className="font-display text-2xl font-bold text-ink">Manual d’administrador</h1>
          <p className="text-ink-2 mt-1">Guia pas a pas amb captures i animacions.</p>
        </header>

        {MANUAL.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-16 space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">{s.titol}</h2>
              {s.intro && <p className="text-ink-2 mt-1">{s.intro}</p>}
            </div>
            {s.passos.map((pas) => (
              <div key={pas.titol} className="bg-surface border border-border rounded-2xl p-4 space-y-3">
                <h3 className="font-display text-base font-semibold text-ink">{pas.titol}</h3>
                {pas.text.map((t, i) => (
                  <p key={i} className="text-sm text-ink-2 leading-relaxed">
                    <Inline text={t} />
                  </p>
                ))}
                {pas.media && (
                  <div className={pas.media.some((m) => m.tipus === 'img' && m.mobil) ? 'flex flex-wrap gap-3 justify-center' : 'space-y-3'}>
                    {pas.media.map((m) => <Figura key={m.fitxer} m={m} />)}
                  </div>
                )}
              </div>
            ))}
          </section>
        ))}
      </article>
    </div>
  );
}

/** **negreta** i *cursiva* simples; el contingut és nostre, no d'usuaris. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') ? <strong key={i} className="text-ink">{p.slice(2, -2)}</strong>
        : p.startsWith('*') ? <em key={i}>{p.slice(1, -1)}</em>
        : p
      )}
    </>
  );
}

function Figura({ m }: { m: Media }) {
  const base = `/manual/${m.fitxer}`;
  if (m.tipus === 'video') {
    return (
      <video
        src={`${base}.webm`}
        aria-label={m.alt}
        className="w-full rounded-xl border border-border"
        autoPlay
        loop
        muted
        playsInline
        controls
        preload="metadata"
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${base}.png`}
      alt={m.alt}
      loading="lazy"
      className={m.mobil ? 'w-[45%] min-w-40 max-w-60 rounded-xl border border-border' : 'w-full rounded-xl border border-border'}
    />
  );
}
