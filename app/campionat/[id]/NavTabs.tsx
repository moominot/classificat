'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useCanManage } from '@/components/ViewerContext';
import { CONFIG_LINKS } from './ConfigSidebar';
import ComandamentProjector from './projector/control/ComandamentProjector';

/** Contingut que es consulta sovint: sempre a dalt, a totes les mides. */
const CONTENT_TABS = [
  { key: '', label: 'Inici' },
  { key: 'jugadors', label: 'Jugadors' },
  { key: 'rondes', label: 'Rondes' },
  { key: 'classificacio', label: 'Classificació' },
  { key: 'estadistiques', label: 'Estadístiques' },
];

/** «Premis»: als jugadors només amb el campionat acabat (Ajustos → Estat); qui gestiona el veu sempre, amb premiats provisionals. */
export default function NavTabs({ id, acabat = false, trobades = false }: { id: string; acabat?: boolean; trobades?: boolean }) {
  const pathname = usePathname();
  const canManage = useCanManage();
  // Al mòbil no hi ha panell lateral: la configuració hi és darrere d'una
  // única pestanya amb una roda dentada, que obre el mateix menú com a
  // calaix. A partir de `lg` el panell és a la dreta (vegeu ConfigSidebar).
  const base = canManage
    ? [...CONTENT_TABS.slice(0, 2), { key: 'etiquetes', label: 'Etiquetes' }, ...CONTENT_TABS.slice(2)]
    : CONTENT_TABS;
  const ambPremis = acabat || canManage ? [...base, { key: 'premis', label: 'Premis' }] : base;
  // Mòdul opcional (Ajustos): de moment només l'organització en veu la pestanya.
  const posRondes = ambPremis.findIndex((t) => t.key === 'rondes') + 1;
  const contingut = trobades && canManage ? [...ambPremis.slice(0, posRondes), { key: 'trobades', label: 'Trobades' }, ...ambPremis.slice(posRondes)] : ambPremis;
  const configActiva = CONFIG_LINKS.some((l) => pathname.startsWith(`/campionat/${id}/${l.key}`));
  const [calaixObert, setCalaixObert] = useState(false);
  const [projectorObert, setProjectorObert] = useState(false);
  useEffect(() => { setCalaixObert(false); setProjectorObert(false); }, [pathname]);

  return (
    <>
    <nav className="sticky top-12 z-10 bg-bg flex gap-6 border-b border-border overflow-x-auto">
      {contingut.map((tab) => {
        const href = tab.key === '' ? `/campionat/${id}` : `/campionat/${id}/${tab.key}`;
        // "Inici" és un prefix de totes les altres pestanyes: cal comparació
        // exacta perquè no quedi marcada com a activa a cada pàgina.
        const active = tab.key === '' ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={tab.key}
            href={href}
            className={`
              py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors
              ${active ? 'border-accent text-ink font-semibold' : 'border-transparent text-ink-3 hover:text-ink-2'}
            `}
          >
            {tab.label}
          </Link>
        );
      })}
      {canManage && (
        <button
          type="button"
          onClick={() => setProjectorObert((v) => !v)}
          aria-label="Control del projector"
          title="Control del projector"
          aria-expanded={projectorObert}
          className={`ml-auto hidden sm:block py-3 pl-2 border-b-2 transition-colors ${
            projectorObert ? 'border-accent text-ink' : 'border-transparent text-ink-3 hover:text-ink-2'
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="4" width="20" height="13" rx="2" />
            <path d="M8 21h8M12 17v4" />
          </svg>
        </button>
      )}
      {canManage && (
        <button
          type="button"
          onClick={() => setCalaixObert(true)}
          aria-label="Configuració"
          title="Configuració"
          className={`lg:hidden ml-auto sm:ml-0 py-3 pl-2 border-b-2 transition-colors ${
            configActiva ? 'border-accent text-ink' : 'border-transparent text-ink-3 hover:text-ink-2'
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      )}
    </nav>
    {canManage && projectorObert && (
      <>
        <button type="button" aria-label="Tanca" className="hidden sm:block fixed inset-0 z-40 cursor-default" onClick={() => setProjectorObert(false)} />
        <div
          className="hidden sm:block fixed right-4 top-28 z-50 w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-8rem)] overflow-y-auto bg-surface border border-border rounded-2xl shadow-xl p-4"
          role="dialog"
          aria-label="Control del projector"
        >
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide">Projector</p>
            <button type="button" onClick={() => setProjectorObert(false)} aria-label="Tanca" className="p-1 text-ink-3 hover:text-ink">✕</button>
          </div>
          <ComandamentProjector tournamentId={id} compacte />
        </div>
      </>
    )}
    {canManage && calaixObert && (
      <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-label="Configuració">
        <aside className="w-64 max-w-[80%] bg-surface border-r border-border p-4 overflow-y-auto shadow-xl">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-ink-3 uppercase tracking-wide">Configuració</p>
            <button type="button" onClick={() => setCalaixObert(false)} aria-label="Tanca" className="p-1 text-ink-3 hover:text-ink">✕</button>
          </div>
          <div className="space-y-0.5">
            {CONFIG_LINKS.map((link) => {
              const href = `/campionat/${id}/${link.key}`;
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={link.key}
                  href={href}
                  onClick={() => setCalaixObert(false)}
                  className={`block px-2.5 py-2 rounded-lg text-sm transition-colors ${
                    active ? 'bg-accent-tint text-accent-ink font-medium' : 'text-ink-2 hover:bg-surface-2'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>
        </aside>
        <button type="button" aria-label="Tanca" className="flex-1 bg-black/40" onClick={() => setCalaixObert(false)} />
      </div>
    )}
    </>
  );
}
