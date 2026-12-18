# Actualitzar l'aplicació des de la web

El superadmin pot actualitzar Classificat des de **menú del compte → Servidor → Actualitzar l'aplicació**. Equival a fer al servidor:

```bash
git pull && docker compose up -d --build
```

## Com funciona (i per què)

L'aplicació corre dins un contenidor Docker **sense `git` ni `docker`** i no ha de tenir cap privilegi sobre el servidor: donar-li el socket de Docker equivaldria a donar-li root. Per això no executa res: només es comunica amb el servidor a través de fitxers a `./data`.

```
[botó] → app escriu data/actualitzar.flag
            ↓
   systemd (unitat .path) veu el fitxer
            ↓
   deploy/actualitzador.sh → git pull --ff-only → docker compose up -d --build
            ↓
   escriu data/actualitzacio.json (estat) i data/actualitzacio.log (sortida)
            ↓
[botó] ← l'app els llegeix i ho mostra; en acabar, recarrega la pàgina
```

- Abans de demanar-ho, l'app fa una **còpia de la base de dades** a `data/backups/abans-actualitzar-*.db` (en conserva les 5 últimes).
- `docker compose up --build` construeix la imatge nova abans de substituir l'antiga: **si la construcció falla, la versió anterior continua en marxa**.
- Només el **superadmin** veu el botó i pot cridar l'API (`/api/server/update`).
- El fitxer senyal sempre és el mateix i l'script no en llegeix res: res del que arriba per la web s'interpreta com a ordre.

## Instal·lació (una sola vegada, al servidor)

Cal `git`, `docker` i `flock` (paquet `util-linux`). Des de la carpeta del repositori:

```bash
sudo bash deploy/instala-actualitzador.sh
```

Crea i activa la unitat `classificat-actualitzador.path` (la vigilant) i el seu servei. Per desfer-ho:

```bash
sudo bash deploy/instala-actualitzador.sh --desinstala
```

Si l'actualitzador no està instal·lat, el botó avisa passats 90 segons sense resposta.

## Consultar què ha passat

```bash
cat data/actualitzacio.json      # estat de l'últim intent
cat data/actualitzacio.log       # sortida de git i docker
journalctl -u classificat-actualitzador.service
```

## Si falla

- **`fatal: detected dubious ownership`:** l'actualitzador corre com a root i el repositori és d'un altre usuari. Des de la versió que ho corregeix, l'script fa el `git pull` **com a propietari del repositori** (amb les seves credencials). Si encara et surt, comprova que el repositori sigui d'un usuari normal (`stat -c %U .`) i fes un `git pull` manual com a aquest usuari per posar-te al dia.
- **`git pull` ha fallat:** hi ha canvis locals al servidor (p. ex. a `.gitignore`) o la branca ha divergit. Soluciona-ho a mà (`git status`, `git checkout <fitxer>`) i torna-ho a provar. L'script usa `--ff-only`: mai fa merges ni sobreescriu res.
- **`docker compose` ha fallat:** mira el registre; la versió anterior segueix funcionant.
- **El botó diu «el servidor no ha recollit la petició»:** l'actualitzador no està instal·lat o la unitat està aturada (`systemctl status classificat-actualitzador.path`).

## Limitacions

- Només per a la instal·lació amb **Docker**. La versió portable (Windows/Mac/Linux sense Docker) no té aquesta opció.
- Actualitza a l'últim commit de la branca que el servidor té desada (normalment `main`); no tria versions.
