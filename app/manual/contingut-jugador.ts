import type { Seccio } from './contingut';

/**
 * Manual per als jugadors (/manual-jugador): públic, sense compte.
 * Els fitxers de `public/manual/jugador-*` els genera
 * `scripts/captura-manual-jugador.js`.
 */
export const MANUAL_JUGADOR: Seccio[] = [
  {
    id: 'resum',
    titol: 'En resum',
    intro: 'Classificat és la web del campionat: hi veus la teva taula, els resultats i la classificació en directe. No cal compte ni contrasenya.',
    passos: [
      {
        titol: 'Què has de fer a cada ronda',
        text: [
          '**1.** Digues qui ets (una sola vegada).',
          '**2.** **Confirma que hi ets**, a la pantalla principal, abans que l’organització faci el sorteig de la ronda següent.',
          '**3.** Mira la teva taula i el teu contrincant.',
          '**4.** En acabar, envia el resultat. Allà mateix pots **confirmar de nou si continues** a la ronda següent.',
        ],
        media: [{ tipus: 'img', fitxer: 'jugador-presencia', alt: 'Pantalla principal amb la pregunta «Jugaràs la ronda 2?»', mobil: true }],
      },
    ],
  },
  {
    id: 'qui-ets',
    titol: '1. Digues qui ets',
    passos: [
      {
        titol: 'Tria el teu nom',
        text: [
          'Obre l’enllaç o escaneja el **codi QR** que et dona l’organització.',
          'A la pantalla principal (**Inici**), a la targeta **«Qui ets?»**, tria el teu nom a la llista i prem **Sóc jo**. El mòbil se’n recorda: no cal tornar-ho a fer.',
          'Si t’has equivocat o el mòbil és d’un altre, prem **No sóc jo**.',
        ],
        media: [
          { tipus: 'video', fitxer: 'jugador-identificar', alt: 'Animació: triar el teu nom', mobil: true },
        ],
      },
    ],
  },
  {
    id: 'assistencia',
    titol: '2. Confirma que hi ets',
    intro: 'Això és el més important: sense la teva resposta, l’organització no sap si t’ha de posar taula.',
    passos: [
      {
        titol: 'A la pantalla principal, abans del sorteig',
        text: [
          'Quan l’organització crea una ronda nova, a dalt de tot d’**Inici** apareix **«Jugaràs la ronda N?»**.',
          'Prem **Hi seré** si jugues, o **No hi seré** si marxes. Pots canviar la resposta mentre no s’hagi fet el sorteig.',
          '**Fes-ho abans del sorteig de la ronda següent:** després ja no et poden afegir ni treure de les taules.',
        ],
        media: [
          { tipus: 'video', fitxer: 'jugador-assistencia', alt: 'Animació: confirmar que hi seràs', mobil: true },
          { tipus: 'img', fitxer: 'jugador-inici', alt: 'Resposta confirmada: «Has confirmat que jugues»', mobil: true },
        ],
      },
      {
        titol: 'També en acabar la partida',
        text: [
          'Si ja has acabat i no has tingut temps de contestar, ho pots fer al **formulari d’enviament del resultat** (pas 4): hi trobaràs **«Continueu a la ronda N?»** amb **Sí / No** per a cada jugador de la taula.',
          'Si algú marxa, no el posaran en cap taula.',
        ],
        media: [{ tipus: 'img', fitxer: 'jugador-continuar', alt: 'Pas «Continueu a la ronda 2?» del formulari', mobil: true }],
      },
    ],
  },
  {
    id: 'taula',
    titol: '3. Mira la teva taula',
    passos: [
      {
        titol: 'Aparellaments',
        text: [
          'Quan l’organització publica la ronda, ves a **Rondes** i obre la ronda en curs. Hi veuràs totes les taules; busca el teu nom.',
          'Si encara no hi surt res, és que la ronda no s’ha publicat: torna-ho a mirar més tard. La pàgina s’actualitza sola.',
        ],
        media: [{ tipus: 'img', fitxer: 'jugador-ronda', alt: 'Taules d’una ronda', mobil: true }],
      },
    ],
  },
  {
    id: 'resultat',
    titol: '4. Envia el resultat',
    passos: [
      {
        titol: 'En acabar la partida',
        text: [
          'Toca la teva taula i segueix l’assistent pas a pas: **puntuació** de cada jugador i, després, les preguntes del campionat (bingos, millor jugada…). Les fotos són opcionals.',
          'Si hi ha ronda següent, el penúltim pas és **«Continueu a la ronda N?»**: marca **Sí** o **No** per a cada jugador.',
          'Al final, revisa-ho i prem **Confirma el resultat**. **Fins que no el confirmes, no es desa.**',
          'Només pots enviar resultats de les **teves** partides i mentre la ronda sigui oberta. Si t’equivoques, avisa l’organització.',
        ],
        media: [
          { tipus: 'video', fitxer: 'jugador-resultat', alt: 'Animació: enviar el resultat', mobil: true },
          { tipus: 'img', fitxer: 'jugador-confirmacio', alt: 'Pas final de confirmació', mobil: true },
        ],
      },
    ],
  },
  {
    id: 'classificacio',
    titol: '5. Mira la classificació',
    passos: [
      {
        titol: 'En directe',
        text: [
          'La pestanya **Desempats** té una sub-pestanya per cada desempat (Buchholz, Buchholz medià, Sonneborn-Berger…) amb **d’on surt el número** de cada jugador. A la **fitxa de cada jugador** hi ha, a més, les seves millors jugades, els bingos de cada partida i una taula per desempat amb el que hi aporta cada partida. Prem qualsevol valor destacat (de la classificació o de la fitxa) i et porta a la taula o llista d’on surt.',
          'A **Classificació** veus la teva posició i els punts, i es posa al dia sola. Si dos jugadors empaten, hi ha una explicació dels **desempats** a la mateixa pàgina.',
        ],
        media: [{ tipus: 'img', fitxer: 'jugador-classificacio', alt: 'Classificació al mòbil', mobil: true }],
      },
    ],
  },
  {
    id: 'trobades',
    titol: '6. Trobades (si n’hi ha)',
    intro: 'Si l’organització convoca una trobada (un dia i un lloc per jugar), apareix la pestanya **Trobades**.',
    passos: [
      {
        titol: 'Digues si hi seràs',
        text: [
          'Prem **Hi seré** o **No hi seré**. Cal haver dit qui ets. Pots canviar-ho quan vulguis, tret que l’organització t’ho hagi marcat ella.',
          'Si hi seràs, mira **Les teves partides pendents**: la que està **marcada** és la prevista per a la trobada. Tria-la (**Jugaré aquesta partida**) i marca **He avisat el rival** quan hi hagis parlat.',
          'Veus també qui més hi serà.',
        ],
      },
      {
        titol: 'Escriure al rival',
        text: [
          'Si tens **compte** i ets inscrit al campionat, pots escriure per **WhatsApp** als rivals que ho hagin **autoritzat** (veuràs el botó a la partida i a la seva pàgina). Mai veus el seu número. Sense compte no surt el botó: demana el contacte a l’organització.',
          '**El teu contacte és privat per defecte.** Si vols que els altres et puguin escriure, desa el teu telèfon (amb prefix, p. ex. +34…) i marca **«Autoritzo…»** a *El meu contacte* (a la teva pàgina de jugador o a Trobades). Ho pots desfer quan vulguis.',
        ],
      },
    ],
  },
  {
    id: 'perfil',
    titol: '7. El teu perfil',
    intro: 'Al botó de dalt a la dreta hi ha **Perfil i preferències**.',
    passos: [
      {
        titol: 'Amb compte',
        text: [
          'Hi veus els **teus campionats** amb la posició i les estadístiques (partides, victòries, derrotes), i pots editar les **teves dades** (nom, àlies, club, correu), el **telèfon** i si **autoritzes** que et contactin, canviar la **contrasenya** o **esborrar les teves dades**.',
          '**Has oblidat la contrasenya?** Desa uns **codis de recuperació** (a *Perfil*): cadascun serveix una vegada per posar-ne una de nova a «Has oblidat la contrasenya?». Si no en tens, demana a l’organització un **enllaç de recuperació**.',
          'El teu correu i telèfon són **privats per defecte**. Si esborres les dades, els resultats es conserven però ja no s’associen a tu («Jugador anònim»).',
        ],
      },
      {
        titol: 'Sense compte (convidat)',
        text: [
          'Només veus, en lectura, el que aquest dispositiu ha triat a «Sóc jo». No pots editar dades personals.',
          'Si vols un compte, prem **Sol·licita el compte**: deixa un contacte (telèfon o correu) i l’organització del campionat t’enviarà un **enllaç d’un sol ús** per crear l’usuari i la contrasenya. Hi trobaràs tot el teu historial. L’organització ho ha d’aprovar.',
        ],
      },
    ],
  },
  {
    id: 'ajuda',
    titol: 'Ajuda ràpida',
    passos: [
      {
        titol: 'Si alguna cosa no quadra',
        text: [
          '**No trobo el meu nom:** demana a l’organització que t’inscrigui (o, si hi ha inscripcions obertes, envia la sol·licitud des d’Inici).',
          '**No veig la pregunta «Jugaràs la ronda N?»:** encara no hi ha ronda nova, o ja has de dir primer qui ets.',
          '**No veig la ronda nova:** encara no s’ha publicat; torna-ho a mirar més tard.',
          '**No veig la pestanya «Trobades»:** l’organització encara no n’ha convocat cap.',
          '**He confirmat el resultat per error:** avisa l’organització; ells el poden corregir.',
        ],
      },
    ],
  },
];
