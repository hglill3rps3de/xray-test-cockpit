# xray-test-cockpit
Prototyp

## Zusammenarbeit

- `main` ist immer deploybar/stabil — niemand pusht direkt dorthin.
- Für jede Änderung einen eigenen Branch anlegen: `git checkout -b <kurzname>/<thema>` (z.B. `hg/login-page`).
- Änderungen committen und pushen: `git push -u origin <branchname>`.
- Pull Request gegen `main` öffnen, mindestens eine Person lässt review.
- Nach dem Merge den eigenen Branch löschen und lokal `git pull` auf `main` machen.

## Mockup

Klickbares Oberflächen-Mockup (Phase 1, Beispieldaten): `mockup/index.html` einfach im Browser öffnen.

## Durchstich-Skripte

Zugangsdaten in `.env` eintragen (Vorlage: `.env.example`), dann:

- `node --env-file=.env scripts/durchstich.mjs TGTM2-6` – Test Execution oder Test Plan nur lesen.
- `node --env-file=.env scripts/testausfuehrung.mjs TGTM2-1` – Trockenlauf: Tests des Plans, Datei-Link aus Schritt 1 (Daten), Prüfung auf SharePoint.
- `… scripts/testausfuehrung.mjs TGTM2-1 --tests=TGTM2-11,TGTM2-13 --ausfuehren` – Test Execution anlegen, mit dem Plan verknüpfen und die Dateien als `<Test-Key>_<Originalname>` in den festen Zielordner kopieren.
