# xray-test-cockpit
Prototyp

## Zusammenarbeit

- `main` ist immer deploybar/stabil — niemand pusht direkt dorthin.
- Für jede Änderung einen eigenen Branch anlegen: `git checkout -b <kurzname>/<thema>` (z.B. `hg/login-page`).
- Änderungen committen und pushen: `git push -u origin <branchname>`.
- Pull Request gegen `main` öffnen, mindestens eine Person lässt review.
- Nach dem Merge den eigenen Branch löschen und lokal `git pull` auf `main` machen.

## Cockpit starten

Voraussetzung: Node.js ab Version 20.6. Einmalig im Projektordner:

```bash
npm install
```

**Mit echten Daten:** Zugangsdaten in `.env` eintragen (Vorlage: `.env.example`), dann

```bash
npm run dev
```

und im Browser http://localhost:5173 öffnen. Jira- und Xray-Zugang aus der `.env` werden automatisch verwendet; in den Einstellungen kann man sie für die eigene Sitzung überschreiben.

**Demo mit Beispieldaten** (ohne Zugangsdaten, keine Verbindung zu Jira/Xray/SharePoint):

```bash
npm run demo
```

Aufbau:

- `backend/` – Backend for Frontend (Node, TypeScript, Fastify). Spricht mit Jira, Xray (GraphQL, EU-Region) und SharePoint (Microsoft Graph). Zugangsdaten bleiben hier.
- `frontend/` – React, TypeScript, Vite, TanStack Query. Seiten: Start/Suche, Test Plan, Testausführung erstellen, Execution-Übersicht, Testdetail, Einstellungen.

Kann SharePoint nicht schreiben (z. B. ohne App-Registrierung), wird die Test Execution trotzdem angelegt; das Protokoll zeigt dann, welche Dateien von Hand in welchen Ordner kopiert werden müssen.

## Mockup

Ursprüngliches Klick-Mockup (statisch, Beispieldaten): `mockup/index.html` im Browser öffnen.

## Durchstich-Skripte

Zugangsdaten in `.env` eintragen (Vorlage: `.env.example`), dann:

- `node --env-file=.env scripts/durchstich.mjs TGTM2-6` – Test Execution oder Test Plan nur lesen.
- `node --env-file=.env scripts/testausfuehrung.mjs TGTM2-1` – Trockenlauf: Tests des Plans, Datei-Link aus Schritt 1 (Daten), Prüfung auf SharePoint.
- `… scripts/testausfuehrung.mjs TGTM2-1 --tests=TGTM2-11,TGTM2-13 --ausfuehren` – Test Execution anlegen, mit dem Plan verknüpfen und die Dateien als `<Test-Key>_<Originalname>` in den festen Zielordner kopieren.
