/**
 * Contingut del manual d'administrador (/manual).
 *
 * Els fitxers de `public/manual/` (PNG i WebM) els genera
 * `scripts/captura-manual.js` contra una aplicació real: si canvia la
 * interfície, es tornen a generar i el manual es manté al dia.
 */
export type Media =
  | { tipus: 'img'; fitxer: string; alt: string; mobil?: boolean }
  | { tipus: 'video'; fitxer: string; alt: string; mobil?: boolean };

export interface Pas {
  titol: string;
  text: string[];
  media?: Media[];
}

export interface Seccio {
  id: string;
  titol: string;
  intro?: string;
  passos: Pas[];
}

export const MANUAL: Seccio[] = [
  {
    id: 'comencem',
    titol: 'Per començar',
    intro: 'Classificat gestiona un campionat: jugadors, rondes, aparellaments, resultats i classificació en directe. Els jugadors només consulten i envien el seu resultat; tu ho controles tot.',
    passos: [
      {
        titol: 'Entra amb el teu compte',
        text: [
          'Ves a l’adreça de l’aplicació i inicia sessió amb el teu usuari i contrasenya.',
          'Si ets **administrador**, només veuràs i gestionaràs els teus campionats. El **superadmin** ho veu tot i crea els comptes (menú del compte → *Usuaris*).',
        ],
        media: [{ tipus: 'img', fitxer: 'login', alt: 'Pantalla d’inici de sessió' }],
      },
      {
        titol: 'Els teus campionats',
        text: [
          'A l’inici hi ha la llista de campionats. Obre’n un per gestionar-lo. Amb **+ Nou campionat** en crees un de nou a partir d’una plantilla.',
          'El menú rodó (la teva inicial, a dalt a la dreta) té les preferències, el servidor i aquest manual.',
        ],
        media: [
          { tipus: 'img', fitxer: 'campionats', alt: 'Llista de campionats' },
          { tipus: 'img', fitxer: 'menu-compte', alt: 'Menú del compte' },
        ],
      },
      {
        titol: 'Com és un campionat per dins',
        text: [
          'A dalt hi ha les pestanyes: **Inici, Jugadors, Etiquetes, Rondes, Classificació, Estadístiques i Premis**.',
          'A l’esquerra (al mòbil, a la roda dentada) hi ha el panell **Configuració**: *Fases, Formulari de resultats, Premis, BARRUF i Ajustos*. Es toquen una vegada i prou.',
        ],
        media: [{ tipus: 'img', fitxer: 'inici', alt: 'Pàgina d’inici d’un campionat' }],
      },
    ],
  },
  {
    id: 'preparar',
    titol: 'Preparar un campionat nou',
    intro: 'Només cal fer-ho una vegada. Si el campionat ja el trobes configurat, salta a «El dia de la ronda».',
    passos: [
      {
        titol: '1. Crea’l',
        text: ['Prem **+ Nou campionat**, escriu el nom i tria una plantilla (Scrabble, Escacs, Genèric…). La plantilla porta ja les preguntes del formulari de resultats.'],
        media: [{ tipus: 'img', fitxer: 'nou-campionat', alt: 'Formulari de campionat nou' }],
      },
      {
        titol: '2. Afegeix els jugadors',
        text: [
          'A **Jugadors**, escriu el nom i prem **+ Afegeix**. També pots **importar un CSV**.',
          'Si el jugador ja té **compte** (o ja ha jugat en un altre campionat), en escriure el nom surt a «Ja al registre»: prem **Afegeix** allà i s’inscriu la mateixa persona, sense duplicar-la. Així l’usuari veu les seves partides i les trobades.',
          'Per **vincular un usuari amb un jugador del BARRUF**: el superadmin ho fa a *Usuaris* (**Vincula**) i, en editar un jugador, també es pot triar el jugador BARRUF. Un número BARRUF només pot ser d’una persona, i si dones d’alta un jugador BARRUF ja vinculat, s’inscriu aquella persona.',
          'Si obres les **inscripcions** (a *Ajustos*), els jugadors es poden apuntar ells mateixos des del mòbil i tu només has d’**acceptar** les sol·licituds a l’Inici.',
        ],
        media: [{ tipus: 'img', fitxer: 'jugadors', alt: 'Llista de jugadors' }],
      },
      {
        titol: '3. Defineix una fase',
        text: [
          '**Abans de crear rondes cal una fase.** Va a *Configuració → Fases → + Nova fase*.',
          'Posa-li un nom, el mètode (per exemple *Sistema suís FIDE*) i de quina a quina ronda va.',
        ],
        media: [{ tipus: 'img', fitxer: 'fase', alt: 'Formulari de nova fase' }],
      },
    ],
  },
  {
    id: 'ronda',
    titol: 'El dia de la ronda',
    intro: 'Aquest és el cicle que repetiràs a cada ronda: crear, controlar qui hi és, sortejar i publicar.',
    passos: [
      {
        titol: '1. Crea la ronda',
        text: ['A **Rondes**, prem **+ Ronda N** i confirma. Neix com a **esborrany**: els jugadors encara no la veuen.'],
        media: [
          { tipus: 'video', fitxer: 'crear-ronda', alt: 'Animació: crear la ronda 1', mobil: true },
        ],
      },
      {
        titol: '2. Controla les entrades i sortides',
        text: [
          'A **Participants**, cada jugador és verd (juga) o desmarcat (no juga). **Desmarca** qui no ha vingut o se’n va; **marca** qui arriba tard.',
          'Els jugadors poden dir *Hi seré / No hi seré* des de la pantalla principal (o, en acabar la partida, al pas «Continueu a la ronda N?» del formulari de resultats) i ho veuràs aquí. Per defecte, qui no ha contestat compta com a present. Demana’ls que ho facin **abans del sorteig**.',
          '**Si algú s’incorpora entre rondes, avisa’l:** quan s’obri la ronda nova, a la pestanya **Inici** ha de **identificar-se** (si ja és a la llista) **o inscriure’s** (si no hi és; cal que hagis activat *Ajustos → General → Permetre inscripcions mentre el campionat és en joc*, o que les inscripcions estiguin obertes) i després marcar **Hi seré**. Ha de fer-ho **abans que facis el sorteig**; si no, no el posaràs en cap taula.',
        ],
        media: [
          { tipus: 'video', fitxer: 'presencia', mobil: true, alt: 'Animació: desmarcar i marcar jugadors' },
          { tipus: 'img', fitxer: 'participants', mobil: true, alt: 'Llista de participants d’una ronda' },
        ],
      },
      {
        titol: '3. Fes el sorteig',
        text: [
          'Prem **Generar aparellaments**. Primer veuràs l’**ordre de seeding**; revisa’l i confirma.',
          'Si el nombre de jugadors és senar, algú fa **bye**: pots **triar-lo tu** o deixar-lo en automàtic. En automàtic (a partir de la ronda 2) pots marcar **«Evita fer bye a qui encara no ha jugat cap partida»**: si el bye tocaria a algú que s’ha incorporat tard, passa a un jugador que ja ha jugat (el que menys byes ha tingut) i t’avisa del canvi. A la primera ronda no s’aplica.',
          'Si t’has equivocat, prem **Esborra els aparellaments** i torna-ho a fer (mentre la ronda no estigui tancada).',
        ],
        media: [
          { tipus: 'video', fitxer: 'sorteig', alt: 'Animació: generar els aparellaments', mobil: true },
          { tipus: 'img', fitxer: 'aparellaments', mobil: true, alt: 'Aparellaments generats' },
        ],
      },
      {
        titol: '4. Publica la ronda',
        text: [
          'Prem **Publica la ronda**. Des d’aquest moment els jugadors veuen la seva taula i poden enviar el resultat.',
          'L’estat passa d’*Esborrany* a **En curs**.',
        ],
        media: [
          { tipus: 'video', fitxer: 'publicar', alt: 'Animació: publicar la ronda', mobil: true },
          { tipus: 'img', fitxer: 'publicada', mobil: true, alt: 'Ronda publicada (en curs)' },
        ],
      },
    ],
  },
  {
    id: 'resultats',
    titol: 'Resultats i tancar la ronda',
    passos: [
      {
        titol: 'Introdueix un resultat',
        text: [
          'Entra a una partida i segueix l’assistent: puntuacions, i les preguntes del formulari (bingos, millor jugada…). Al final, **Confirma el resultat**.',
          'Tu pots corregir un resultat **sempre**, encara que la ronda estigui tancada. Els jugadors només el seu i mentre la ronda sigui oberta.',
          'També pots **importar resultats per CSV** des de la pàgina de la ronda.',
        ],
        media: [
          { tipus: 'video', fitxer: 'resultat', alt: 'Animació: introduir un resultat', mobil: true },
          { tipus: 'img', fitxer: 'confirma-resultat', mobil: true, alt: 'Pas de confirmació del resultat' },
        ],
      },
      {
        titol: 'Tanca la ronda',
        text: [
          'Quan tinguis els resultats, prem **Tanca la ronda**: els jugadors ja no poden editar. Si cal corregir alguna cosa, **Reobre la ronda**.',
          'Torna al pas 1 amb la ronda següent.',
        ],
        media: [
          { tipus: 'video', fitxer: 'tancar', alt: 'Animació: tancar la ronda', mobil: true },
          { tipus: 'img', fitxer: 'tancada', mobil: true, alt: 'Ronda tancada' },
        ],
      },
      {
        titol: 'Classificació',
        text: ['Es calcula sola i s’actualitza en directe. Pots filtrar-la per grup o etiqueta.'],
        media: [{ tipus: 'img', fitxer: 'classificacio', alt: 'Classificació' }],
      },
    ],
  },
  {
    id: 'registre',
    titol: 'Registre de persones i duplicats',
    intro: 'Cada jugador és una **persona** única que pot participar en molts campionats. Si en queda duplicat, es perd l’historial i el vincle amb el BARRUF.',
    passos: [
      {
        titol: 'Evita els duplicats en afegir',
        text: [
          'En afegir un jugador, un compte o acceptar una sol·licitud, l’aplicació et suggereix **«Ja al registre»**: tria la persona existent en lloc de crear-ne una de nova. Un jugador del **BARRUF** ja vinculat sempre és aquella persona.',
          'En **importar un CSV**, cada fila amb un nom que ja és al registre porta un selector: *persona nova* o *és X*. Mai es fusiona sol.',
        ],
      },
      {
        titol: 'Sol·licituds de compte dels jugadors',
        text: [
          'Un jugador sense compte pot **sol·licitar-ne** un des del botó de dalt a la dreta (després d’haver dit qui és a «Sóc jo»). Surt a *Inici* i a *Jugadors* com a **Sol·licituds de compte**.',
          '**Verifica qui és** pel contacte que ha deixat (**Mostra els contactes**) i prem **Aprova i genera l’enllaç**: és d’**un sol ús** i caduca en 7 dies. L’enllaç **només es veu aquesta vegada** (copia’l o envia’l per WhatsApp); si es perd, **Torna a generar**. Mai s’aprova sol: sense la teva aprovació no s’associa cap compte a l’historial d’una persona.',
        ],
      },
      {
        titol: 'Un jugador ha oblidat la contrasenya',
        text: [
          'L’aplicació no envia correus. A la **fitxa del jugador** (Jugadors → el seu nom) prem **Genera enllaç de recuperació**: és d’**un sol ús**, caduca en **2 hores** i només es veu aquesta vegada. Fes-l’hi arribar pel seu contacte (**Envia per WhatsApp**) després de **verificar que és ell**.',
          'Tu només pots recuperar comptes de jugadors dels teus campionats; els d’administrador els recupera el superadmin. Després de molts intents fallits, el login es bloqueja 15 minuts.',
        ],
      },
      {
        titol: 'Fusiona els duplicats',
        text: [
          'Al menú del compte, **Registre de persones**: surten els possibles duplicats (mateix BARRUF o mateix nom). Tria qui s’**elimina** i qui es **conserva**: veuràs què s’arrossega (competicions, partides, compte) i què hereta. Els **resultats no es toquen**.',
          'No es pot fusionar si les dues persones tenen compte, són al mateix campionat o tenen números BARRUF diferents. Cada fusió queda a l’**historial** i es pot **desfer**.',
        ],
      },
    ],
  },
  {
    id: 'trobades',
    titol: 'Trobades (opcional)',
    intro: 'Per a lligues amb jornades presencials (p. ex. «quedem els dimecres»): els jugadors diuen si hi seran i quina partida jugaran, i tu veus qui hi haurà i què es jugarà de debò.',
    passos: [
      {
        titol: '1. Activa-ho',
        text: [
          'Ves a *Ajustos → General* i activa **Trobades**. Apagat (per defecte) no apareix res. Un cop activat surt la pestanya **Trobades**.',
        ],
      },
      {
        titol: '2. Prepara la propera trobada',
        text: [
          'A **Trobades** indica el **dia i l’hora**, el **lloc** i unes notes. Hi ha una sola trobada, «la propera».',
          'Marca les **partides que tocaria jugar** (aparellaments sense resultat). Quan ho tinguis, prem **Confirma i publica**: fins aleshores és un esborrany que els jugadors no veuen.',
        ],
      },
      {
        titol: '3. Segueix qui hi serà',
        text: [
          'Veus qui hi serà, qui no i qui no ha respost, i per a cada partida prevista si **es jugarà** (els dos hi seran i l’han triada), **per confirmar** o **no es jugarà** (algú no ve). Es refresca sol.',
          'Pots marcar tu qualsevol jugador (**Hi és** / **No hi és**): el que marques tu **preval** i el jugador no ho pot desfer. **Treu la marca** el deixa sense resposta.',
        ],
      },
      {
        titol: 'El telèfon dels jugadors',
        text: [
          'A *Jugadors* pots desar el **telèfon** de cada jugador amb el **prefix internacional** (p. ex. +34 612 345 678); sense prefix no es desa.',
          'Les dades personals (telèfon, correu) estan **amagades per defecte**: no surten a cap llista ni pàgina. Tu pots veure el telèfon prement **Mostra** a la fitxa del jugador o en editar-lo; els altres jugadors amb **compte** només poden fer servir el botó de **WhatsApp**, sense veure el número, i **només si el jugador ho ha autoritzat** (cada jugador ho decideix des del seu compte, per defecte no). Els convidats i els qui només han triat el nom («Sóc jo») no veuen cap botó.',
        ],
      },
    ],
  },
  {
    id: 'mobil',
    titol: 'Des del mòbil',
    passos: [
      {
        titol: 'Tot funciona al mòbil',
        text: [
          'Pots gestionar la ronda des del telèfon. Els jugadors hi entren escanejant el **codi QR** (botó *Compartir*, a dalt) i no necessiten compte. Tenen el seu propi manual (pestanya **Jugadors**, a dalt): és públic, a l’adreça /manual-jugador, i pots compartir-los l’enllaç.',
        ],
        media: [
          { tipus: 'img', fitxer: 'mobil-admin', alt: 'Ronda vista des del mòbil com a administrador', mobil: true },
          { tipus: 'img', fitxer: 'mobil-jugador', alt: 'Campionat vist des del mòbil com a jugador', mobil: true },
        ],
      },
    ],
  },
  {
    id: 'problemes',
    titol: 'Si alguna cosa falla',
    passos: [
      {
        titol: 'Problemes habituals',
        text: [
          '**No puc crear rondes:** cal una fase (*Configuració → Fases*).',
          '**No em deixa publicar:** primer cal generar els aparellaments.',
          '**Un jugador no apareix al sorteig:** comprova que estigui a *Jugadors* i marcat a *Participants*.',
          '**M’he equivocat amb el sorteig:** *Esborra els aparellaments* i genera’ls de nou.',
          '**Còpia de seguretat:** pots exportar i importar tota la base de dades des del menú del compte → *Servidor*. Fes-ne una abans de cada esdeveniment.',
        ],
      },
    ],
  },
];
