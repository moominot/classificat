'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Taula { id: string; taula: number; jugadors: { nom: string; punts: number | null }[] }
interface Aparellaments { ronda: number; fase: string | null; taules: Taula[] }
export interface Columna { label: string; dreta?: boolean; gran?: boolean; ample?: boolean; /** Amplada mínima (CSS), perquè la columna no s'encongeixi. */ minW?: string }
export interface Classificacio { id: string; titol: string; columnes: Columna[]; files: string[][] }

/** Missatges entre el projector i el comandament (pestanyes del mateix navegador). */
export type EstatProjector = {
  pantalles: { id: string; titol: string }[];
  pantalla: string;
  pagina: number;
  totalPagines: number;
  auto: boolean;
};
export type Ordre =
  | { tipus: 'pantalla'; id: string }
  | { tipus: 'pagina'; delta: number }
  | { tipus: 'auto'; valor: boolean }
  | { tipus: 'hola' };

export const canalProjector = (tournamentId: string) => `projector-${tournamentId}`;

const SEGONS_PAGINA = 10;
const SEGONS_REFRESC = 5;

/**
 * Pantalla completa per al màster: aparellaments i totes les classificacions,
 * en pàgines que s'avancen soles. Es pot governar amb el teclat (← → espai,
 * `f` pantalla completa, `a` auto, `1`…`9` tria la pantalla) o des del
 * comandament (`/projector/control`), obert al mateix navegador a l'altra
 * pantalla del PC.
 *
 * Tapa la capçalera i la navegació del campionat (`fixed inset-0`).
 */
export default function Projector({
  tournamentId,
  nomCampionat,
  aparellaments,
  classificacions,
  inicial,
}: {
  tournamentId: string;
  nomCampionat: string;
  aparellaments: Aparellaments | null;
  classificacions: Classificacio[];
  inicial: string;
}) {
  const router = useRouter();
  const pantalles = [{ id: 'aparellaments', titol: 'Aparellaments' }, ...classificacions.map((c) => ({ id: c.id, titol: c.titol }))];
  const [pantallaId, setPantallaId] = useState(inicial);
  const [pagina, setPagina] = useState(0);
  const [auto, setAuto] = useState(true);
  const [alt, setAlt] = useState(800);
  const [ample, setAmple] = useState(1280);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const arrel = useRef<HTMLDivElement>(null);
  const canal = useRef<BroadcastChannel | null>(null);

  const pantalla = pantalles.some((p) => p.id === pantallaId) ? pantallaId : 'aparellaments';
  const classActual = classificacions.find((c) => c.id === pantalla) ?? null;

  useEffect(() => {
    const mesura = () => { setAlt(window.innerHeight); setAmple(window.innerWidth); };
    mesura();
    window.addEventListener('resize', mesura);
    const fs = () => setPantallaCompleta(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', fs);
    return () => { window.removeEventListener('resize', mesura); document.removeEventListener('fullscreenchange', fs); };
  }, []);

  // Refresc de dades (resultats i aparellaments nous).
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, SEGONS_REFRESC * 1000);
    return () => clearInterval(t);
  }, [router]);

  const filaPx = alt < 700 ? 52 : 64;
  const filesPerPagina = Math.max(4, Math.floor((alt - 150) / filaPx));
  const columnes = ample >= 1500 ? 3 : ample >= 900 ? 2 : 1;
  const taulesPerPagina = Math.max(columnes, Math.floor((alt - 170) / 120) * columnes);

  const taules = aparellaments?.taules ?? [];
  const totalPagines = Math.max(
    1,
    classActual ? Math.ceil(classActual.files.length / filesPerPagina) : Math.ceil(taules.length / taulesPerPagina)
  );
  const paginaActual = Math.min(pagina, totalPagines - 1);

  function triaPantalla(id: string) { setPantallaId(id); setPagina(0); }
  function canviaPagina(delta: number) {
    setPagina((p) => (Math.min(p, totalPagines - 1) + delta + totalPagines) % totalPagines);
  }

  // Avanç automàtic: passa de pàgina i, en acabar, a la pantalla següent.
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => {
      if (paginaActual + 1 < totalPagines) { setPagina(paginaActual + 1); return; }
      const i = pantalles.findIndex((p) => p.id === pantalla);
      setPantallaId(pantalles[(i + 1) % pantalles.length].id);
      setPagina(0);
    }, SEGONS_PAGINA * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, paginaActual, totalPagines, pantalla, pantalles.length]);

  // Comandament: rep ordres i en retorna l'estat.
  const estat: EstatProjector = { pantalles, pantalla, pagina: paginaActual, totalPagines, auto };
  const estatRef = useRef(estat);
  estatRef.current = estat;
  const ordresRef = useRef<(o: Ordre) => void>(() => {});
  ordresRef.current = (o) => {
    if (o.tipus === 'pantalla') triaPantalla(o.id);
    else if (o.tipus === 'pagina') canviaPagina(o.delta);
    else if (o.tipus === 'auto') setAuto(o.valor);
    else canal.current?.postMessage(estatRef.current);
  };
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const c = new BroadcastChannel(canalProjector(tournamentId));
    canal.current = c;
    c.onmessage = (e: MessageEvent<Ordre>) => ordresRef.current(e.data);
    c.postMessage(estatRef.current);
    return () => { c.close(); canal.current = null; };
  }, [tournamentId]);
  useEffect(() => { canal.current?.postMessage(estat); });

  function alternaPantallaCompleta() {
    if (document.fullscreenElement) document.exitFullscreen();
    else arrel.current?.requestFullscreen?.().catch(() => {});
  }

  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); canviaPagina(1); }
      else if (e.key === 'ArrowLeft') canviaPagina(-1);
      else if (e.key === 'f' || e.key === 'F') alternaPantallaCompleta();
      else if (e.key === 'a' || e.key === 'A') setAuto((v) => !v);
      else if (/^[1-9]$/.test(e.key) && pantalles[Number(e.key) - 1]) triaPantalla(pantalles[Number(e.key) - 1].id);
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  const btn = (actiu: boolean) =>
    `px-4 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${actiu ? 'bg-accent text-surface' : 'bg-surface-2 text-ink-2 hover:text-ink'}`;
  const titolPantalla = classActual
    ? classActual.titol
    : aparellaments
      ? `Aparellaments · Ronda ${aparellaments.ronda}${aparellaments.fase ? ` · ${aparellaments.fase}` : ''}`
      : 'Aparellaments';

  return (
    <div ref={arrel} className="fixed inset-0 z-[100] bg-surface text-ink flex flex-col overflow-hidden">
      <header className="flex items-center gap-4 px-8 py-4 border-b border-border flex-shrink-0">
        <div className="min-w-0 flex-1">
          <h1 className="font-display font-black text-3xl truncate">{nomCampionat}</h1>
          <p className="text-lg text-ink-3">{titolPantalla}</p>
        </div>
        <div className="flex items-center gap-2 max-w-[55%] overflow-x-auto opacity-40 hover:opacity-100 transition-opacity">
          {pantalles.map((p) => (
            <button key={p.id} className={btn(pantalla === p.id)} onClick={() => triaPantalla(p.id)}>{p.titol}</button>
          ))}
          <button className={btn(auto)} onClick={() => setAuto((v) => !v)} title="Avanç automàtic (a)">{auto ? 'Auto ✓' : 'Auto'}</button>
          <button className={btn(pantallaCompleta)} onClick={alternaPantallaCompleta} title="Pantalla completa (f)">⛶</button>
        </div>
      </header>

      <main className="flex-1 min-h-0 px-8 py-5">
        {classActual ? (
          <table className="w-full text-2xl">
            <thead>
              <tr className="text-left text-base uppercase tracking-wide text-ink-3 border-b-2 border-border">
                {classActual.columnes.map((c) => (
                  <th
                    key={c.label}
                    style={c.minW ? { minWidth: c.minW } : undefined}
                    className={`px-3 py-2 whitespace-nowrap ${c.dreta ? 'text-right' : ''} ${c.label === '#' ? 'w-20' : ''}`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {classActual.files.slice(paginaActual * filesPerPagina, (paginaActual + 1) * filesPerPagina).map((fila, i) => (
                <tr key={i} style={{ height: filaPx }}>
                  {fila.map((cel, j) => {
                    const c = classActual.columnes[j];
                    return (
                      <td
                        key={j}
                        style={c?.minW ? { minWidth: c.minW } : undefined}
                        className={`px-3 tabular-nums ${c?.ample ? '' : 'whitespace-nowrap'} ${c?.dreta ? 'text-right' : ''} ${
                          j === 0 ? 'font-display font-black text-accent-ink'
                            : c?.gran ? 'font-display font-black'
                            : c?.ample ? 'font-semibold truncate max-w-0 w-full'
                            : 'text-ink-3'
                        }`}
                      >
                        {cel}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : !aparellaments ? (
          <Buit text="Encara no hi ha aparellaments publicats." />
        ) : taules.length === 0 ? (
          <Buit text={`La ronda ${aparellaments.ronda} encara no té aparellaments.`} />
        ) : (
          <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columnes}, minmax(0, 1fr))` }}>
            {taules.slice(paginaActual * taulesPerPagina, (paginaActual + 1) * taulesPerPagina).map((t) => (
              <div key={t.id} className="rounded-2xl border-2 border-border bg-surface-2 px-5 py-3 flex items-center gap-5">
                <span className="font-display font-black text-4xl text-accent-ink tabular-nums w-24 flex-shrink-0">
                  {t.jugadors.length > 1 ? `T${t.taula}` : 'Bye'}
                </span>
                <div className="flex-1 min-w-0 space-y-1">
                  {t.jugadors.map((j, i) => (
                    <div key={i} className="flex items-baseline justify-between gap-3">
                      <span className="text-2xl font-semibold truncate">{j.nom}</span>
                      {j.punts !== null && <span className="font-display font-bold text-2xl tabular-nums">{j.punts}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {totalPagines > 1 && (
        <footer className="flex items-center justify-center gap-2 pb-3 flex-shrink-0">
          {Array.from({ length: totalPagines }, (_, i) => (
            <span key={i} className={`h-2.5 rounded-full transition-all ${i === paginaActual ? 'w-8 bg-accent' : 'w-2.5 bg-border'}`} />
          ))}
        </footer>
      )}
    </div>
  );
}

function Buit({ text }: { text: string }) {
  return <div className="h-full flex items-center justify-center text-3xl text-ink-3">{text}</div>;
}
