import type { Metadata } from 'next';
import Manual from '../manual/Manual';
import { MANUAL_JUGADOR } from '../manual/contingut-jugador';

export const metadata: Metadata = { title: 'Com funciona — Classificat' };

/** Manual per a jugadors: públic, sense compte (els jugadors no en tenen). */
export default function ManualJugadorPage() {
  return (
    <Manual
      titol="Manual per a jugadors"
      subtitol="Què has de fer a cada ronda, pas a pas."
      seccions={MANUAL_JUGADOR}
    />
  );
}
