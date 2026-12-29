<p align="center">
  <img src="assets/craftsuite-256.png" alt="" width="128">
</p>

<h1 align="center">CraftSuite</h1>

<p align="center"><b>ReelCraft, FilmCraft und EffectCraft in einer App.</b><br>
ReelCraft zum Schneiden und Animieren auf Handy und PC, dazu Videoschnitt wie in Premiere Pro und Motion Graphics wie in After Effects.</p>

<p align="center">
  <img src="docs/startfenster.png" alt="Das CraftSuite-Startfenster mit ReelCraft, FilmCraft und EffectCraft" width="720">
</p>

## Was ist das?

Beim Start von CraftSuite erscheint ein Auswahlfenster mit den drei Apps. Ein Klick (oder die Taste
`1`, `2` oder `3`) startet die gewählte App, das Startfenster schließt sich.

| App | Wofür | Version |
|---|---|---|
| **ReelCraft** | Schneiden, animieren, Vorlagen und KI, für Handy und PC, im Browser | 1.0.0 |
| **FilmCraft** | Videoschnitt, Farbkorrektur und Ton, aufgebaut wie Adobe Premiere Pro | 0.6.0 |
| **EffectCraft** | Motion Graphics und visuelle Effekte, aufgebaut wie Adobe After Effects | 0.8.0 |

FilmCraft und EffectCraft sind die Originale, aus ihrem Quellcode gebaut, mit allen ihren Funktionen eins zu eins,
einschließlich der Kommandozeilen-Tools und MCP-Server. CraftSuite ergänzt nur kleine Verbesserungen,
die als Patch-Dateien in `patches/` liegen und beim Bauen angewendet werden:

| Patch | Was er ändert |
|---|---|
| `patches/effectcraft/0001-…` | Ein Video, das länger als die Komposition ist, verlängert die Komposition (und den Arbeitsbereich) auf die ganze Cliplänge, statt am alten Ende abgeschnitten zu werden. |
| `patches/filmcraft/0001-…` | Nach dem Export erscheint „Export abgeschlossen“ mit dem Speicherort und „Im Ordner zeigen“ (vorher gab es nur einen kleinen Fortschrittsbalken, der wortlos verschwand). Standard-Speicherort unter Windows ist der Videos-Ordner statt des Benutzerordners. |

## ReelCraft

**https://tonisagmeister11-design.github.io/CraftSuite/reelcraft/** (eigener Code in `reelcraft/`)

- **Schneiden:** magnetische Hauptspur, beliebig viele Ebenen, Tempo-Kurven, Rückwärts, Standbild,
  Beat-Erkennung mit Einrasten auf den Takt.
- **Animieren:** Keyframes mit Kurven-Editor, fertige Ein-, Aus- und Dauer-Animationen, Kamerafahrten,
  Masken, Bewegungsunschärfe.
- **Rendern:** eine WebGL2-Engine für Vorschau und Export. Export als MP4, WebM, nur Ton oder Bild,
  bis 4K.
- **Vorlagen:** 38 ganze Videos, dazu Texte, Looks, Effekte, Übergänge, Musik und Geräusche. Alles ist im
  Programm selbst erzeugt, keine fremden Videos oder Songs.
- **Handy:** eigene Bedienung mit Leiste unten. Über „Zum Home-Bildschirm“ wird daraus eine App, die
  nach dem ersten Öffnen auch ohne Internet startet.
- **KI:** im Fenster „KI“ einen API-Schlüssel von [Groq](https://console.groq.com/keys) eintragen und
  schreiben, was sich ändern soll („mach bei Clip 2 einen Glitch rein“). Jede Anweisung ist ein
  Rückgängig-Schritt. Der Schlüssel bleibt im Browser und steht nie in Projekten oder Exporten. An Groq
  gehen die Anweisung und eine Textbeschreibung des Projekts, für automatische Untertitel auch der Ton.

Videos, Fotos und Projekte liegen nur im Browser des Geräts. Wer die Browserdaten löscht, löscht auch die
Projekte, deshalb gibt es im Export-Fenster „Projektdatei sichern“.

Entwickeln: `cd reelcraft && npm ci && npm run dev`, fertig bauen mit `npm run build` (Ordner `dist/`).

## Im Browser (ohne Installation)

**https://tonisagmeister11-design.github.io/CraftSuite/** öffnen, App anklicken, fertig.

FilmCraft und EffectCraft sind dort dieselben Apps wie auf dem Desktop, als WebAssembly im Browser (am besten Chrome oder Edge, wegen WebGPU), mit den
Verbesserungen aus `patches/`. Videos werden nicht hochgeladen, alles bleibt im Browser und auf dem PC;
Exporte landen als Download. Im Browser fehlt nur, was dort technisch nicht geht (in FilmCraft z. B.
Render-Vorschauen und Proxys, in EffectCraft die installierten Systemschriften), und große Projekte
laufen auf dem Desktop schneller. Gebaut und veröffentlicht wird das von `.github/workflows/web.yml`
(GitHub Pages); die Startseite ist `web/index.html`.

## Installieren (Windows)

1. Unter [Releases](../../releases) (oder im letzten Lauf unter [Actions](../../actions) bei
   „Artifacts“) **`CraftSuite-Setup-….exe`** herunterladen.
2. Doppelklicken und durchklicken. CraftSuite wird **nur für deinen Benutzer** installiert
   (`%LOCALAPPDATA%\Programs\CraftSuite`): **kein Admin-Passwort, keine PIN**. Danach steht es im
   Startmenü (auf Wunsch auch auf dem Desktop), und `.fcproj`-/`.ecproj`-Dateien öffnen sich per
   Doppelklick in der richtigen App.
3. Bei der Windows-Warnung „Weitere Informationen“ und dann „Trotzdem ausführen“ wählen (die Dateien
   sind nicht digital signiert).

Alternativ gibt es eine **Portable-Version** zum Entpacken und Starten, ganz ohne Installation.

## Zuverlässiger Start

Manche Grafiktreiber lassen FilmCraft und EffectCraft beim Öffnen des Fensters abstürzen (beide Projekte
beschreiben das). Deshalb bleibt das Startfenster offen, bis die App wirklich steht („… wird gestartet“).
Stürzt sie beim Start ab, startet CraftSuite sie automatisch neu, der Reihe nach mit DirectX 12, Vulkan
und OpenGL, und merkt sich den Grafikmodus, der funktioniert hat (`%APPDATA%\CraftSuite\start.txt`).
Klappt keiner, zeigt das Startfenster, was passiert ist.

## Bedienung

- **Maus:** auf eine Karte klicken.
- **Tastatur:** `1` = ReelCraft, `2` = FilmCraft, `3` = EffectCraft, oder Pfeiltasten und `Enter`. `Esc` schließt.
- **Projektdatei:** Eine Datei auf `CraftSuite.exe` ziehen oder damit öffnen. `.fcproj` startet
  FilmCraft, `.ecproj` / `.ecprojx` startet EffectCraft, ohne Startfenster.
- **ReelCraft** öffnet sich in einem eigenen Fenster von Edge oder Chrome (sonst im Standardbrowser) und
  braucht dafür Internet. Direkt geht es mit `CraftSuite --reelcraft`.
- **Kommandozeile:** `CraftSuite --filmcraft …` oder `CraftSuite --effectcraft …`. Alle weiteren
  Argumente gehen unverändert an die App.

## Aufbau

```
CraftSuite/
├── CraftSuite.exe          das Startfenster
├── FilmCraft/
│   ├── filmcraft.exe       FilmCraft (Original)
│   └── filmcraft-cli.exe   Kommandozeile und MCP-Server
└── EffectCraft/
    ├── effectcraft.exe     EffectCraft (Original)
    └── effectcraft-cli.exe Kommandozeile und MCP-Server
```

Im Repository:

| Pfad | Inhalt |
|---|---|
| `src/main.rs` | das Startfenster (Rust, egui) |
| `reelcraft/` | ReelCraft (TypeScript, Preact, WebGL2, [mediabunny](https://mediabunny.dev)) |
| `vendor/filmcraft` | FilmCraft als Git-Submodul, festgelegt auf `v0.6.0` |
| `vendor/effectcraft` | EffectCraft als Git-Submodul, festgelegt auf `v0.8.0` |
| `patches/` | kleine Verbesserungen an den Apps, beim Bauen angewendet |
| `web/index.html` | die Startseite der Browser-Version |
| `installer/CraftSuite.iss` | der Installer (Inno Setup, pro Benutzer, ohne Admin) |
| `packaging/assemble.sh` | baut den fertigen Ordner aus den drei Programmen zusammen |
| `.github/workflows/windows.yml` | baut alles für Windows und erstellt das ZIP |

Jede App wird in ihrem eigenen Workspace mit ihrer eigenen `Cargo.lock` gebaut, genau wie bei ihren
offiziellen Releases. So verhalten sie sich exakt wie die Originale.

## Selbst bauen

Benötigt [Rust](https://rustup.rs/) 1.95 oder neuer.

```sh
git clone --recurse-submodules https://github.com/<du>/CraftSuite
cd CraftSuite
(cd vendor/filmcraft   && cargo build --release --locked -p filmcraft   -p filmcraft-cli)
(cd vendor/effectcraft && cargo build --release --locked -p effectcraft -p effectcraft-cli)
cargo build --release --locked
packaging/assemble.sh dist/CraftSuite target/release/craftsuite \
  vendor/filmcraft/target/release vendor/effectcraft/target/release   # unter Windows: … .exe
```

Zum Entwickeln am Startfenster lassen sich die Apps auch über Umgebungsvariablen angeben:
`CRAFTSUITE_FILMCRAFT=/pfad/zu/filmcraft` und `CRAFTSUITE_EFFECTCRAFT=/pfad/zu/effectcraft`.

## Neue Versionen der Apps übernehmen

```sh
cd vendor/filmcraft   && git fetch --depth 1 origin tag v0.7.0 && git checkout v0.7.0 && cd ../..
cd vendor/effectcraft && git fetch --depth 1 origin tag v0.9.0 && git checkout v0.9.0 && cd ../..
git commit -am "FilmCraft 0.7.0, EffectCraft 0.9.0"
```

Die Versionsnummern im Startfenster werden beim Bauen automatisch aus den Submodulen gelesen.
Ein Tag wie `v0.2.0` erstellt über GitHub Actions ein Release mit dem fertigen ZIP.

## Lizenz und Herkunft

[FilmCraft](https://github.com/storytold/filmcraft) und [EffectCraft](https://github.com/storytold/effectcraft)
stammen vom ArtCraft-Team und den Mitwirkenden der Projekte und stehen unter MIT OR Apache-2.0.
Ihre Lizenztexte und Hinweise liegen im fertigen Paket in den Ordnern `FilmCraft/` und `EffectCraft/`.
Die App-Icons sind Teil dieser Projekte und stehen unter derselben Lizenz.

Das Startfenster und ReelCraft (dieses Repository ohne `vendor/`) stehen ebenfalls unter
[MIT](LICENSE-MIT) OR [Apache-2.0](LICENSE-APACHE).

CraftSuite ist ein unabhängiges Projekt und nicht mit ArtCraft verbunden. Adobe, Premiere Pro und
After Effects sind Marken von Adobe Inc.; CraftSuite steht in keiner Verbindung zu Adobe.
