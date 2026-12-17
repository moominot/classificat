# Classificat — Manual breu per a administradors

Classificat gestiona un campionat: jugadors, rondes, aparellaments, resultats i classificació en directe. Els jugadors només el consulten; tu el gestiones.

## 1. Rols

| Rol | Què pot fer |
|---|---|
| **Superadmin** | Tot: tots els campionats, els comptes (`/usuaris`) i la configuració global (`/configuracio`). |
| **Admin** | Gestionar **només els seus campionats** (els que ha creat o on l'han afegit com a coadministrador). |
| **Visitant / jugador** | Consultar i enviar els resultats de la seva partida. Sense compte. |

## 2. Primer accés

1. Entra a `/login` amb el teu usuari i contrasenya.
2. El primer superadmin es crea en arrencar amb la variable `SUPERADMIN_PASSWORD` (o `DIRECTOR_PASSWORD`); l'usuari és `admin`. **Canvia-hi la contrasenya.**
3. El superadmin crea la resta de comptes a **Usuaris**.

## 3. Flux d'un campionat

1. **Crea'l** a la pàgina d'inici: nom i plantilla (de sèrie o desada).
2. **Defineix una fase** (*Configuració → Fases → + Nova fase*): **sense fase no es poden crear rondes**.
3. **Afegeix jugadors** a *Jugadors* (a mà o important una llista). Pots obrir **inscripcions** perquè els jugadors se sol·licitin ells mateixos i tu les acceptis. Un cop el campionat és **en joc**, les inscripcions es tanquen, tret que activis *Ajustos → General → Permetre inscripcions mentre el campionat és en joc*. Qui s'incorpora entre rondes ha de **identificar-se o inscriure's** i marcar **Hi seré** a la pestanya **Inici** quan s'obre la ronda nova i **abans del sorteig**: avisa'l.
4. **Etiquetes**: serveixen per agrupar jugadors (categories, grups) i filtrar la classificació.
5. **Configura** (panell «Configuració», a la dreta; al mòbil, la roda dentada):
   - *Fases*: com es desenvolupa el campionat (suís, eliminatòria…).
   - *Formulari resultats*: preguntes que es fan en enviar un resultat.
   - *Configura premis*, *BARRUF* i *Ajustos* (estat, aspecte, cartell).
6. **Crea una ronda** a *Rondes*. Els jugadors confirmen a Inici si hi són (presència).
7. **Genera els aparellaments** de la ronda (automàtics o per CSV).
8. **Introdueix els resultats** (tu, o els jugadors des del mòbil). També es poden importar per CSV o per full de puntuació (OCR, requereix clau d'Anthropic).
9. **Tanca la ronda / fase** i repeteix des del punt 5.
10. En acabar, marca el campionat com a **acabat** (*Ajustos → Estat*): apareixen els **Premis** als jugadors.

La classificació s'actualitza sola; no cal recarregar.

## 4. Eines útils

- **Codi QR** del campionat: el comparteixes perquè els jugadors hi entrin.
- **Projector**: pantalla pública amb la classificació; es controla des del comandament de la barra superior.
- **Exportacions**: Excel i SwissPerfect. També es pot importar un torneig de SwissPerfect.
- **Còpia de seguretat**: *Configuració* permet exportar/importar tota la base de dades. Fes-ne abans de cada esdeveniment.

## 5. Instal·lació i manteniment

- **Docker**: `docker compose up -d` (port 3001). Dades a `./data` (SQLite) i imatges a `./uploads`: **fes-ne còpia**.
- **Local** (Windows/Mac/Linux): `launcher/iniciar.bat` o `iniciar.sh`; et deixa continuar, importar o crear una base de dades.
- Copia `.env.production.example` a `.env.production` i omple:
  - `SESSION_SECRET` (mínim 32 caràcters aleatoris),
  - `SUPERADMIN_PASSWORD`,
  - `ANTHROPIC_API_KEY` (opcional, només per a l'OCR),
  - `COOKIE_SECURE=true` **només** si serveixes per HTTPS.

## 6. Consells

- Fes còpia de la base de dades abans de tancar fases o importar dades.
- Dona el rol **admin** (no superadmin) a qui només ha de portar un campionat.
- Si algú no pot iniciar sessió, mira que el compte estigui **actiu** a Usuaris.
- Si el login no es manté per HTTP, comprova que `COOKIE_SECURE` sigui `false`.
