#!/usr/bin/env node
// Durchstich Phase 1b: Aus einem Test Plan eine Test Execution anlegen und die
// EDI-Dateien aus Schritt 1 (Feld "Daten") in den festen SharePoint-Zielordner kopieren.
//
// Standard ist ein TROCKENLAUF: Es wird nur gelesen und angezeigt, was passieren würde.
// Erst mit --ausfuehren wird in Xray angelegt und auf SharePoint kopiert.
//
// Aufruf:
//   node --env-file=.env scripts/testausfuehrung.mjs TGTM2-1
//   node --env-file=.env scripts/testausfuehrung.mjs TGTM2-1 --tests=TGTM2-11,TGTM2-13
//   node --env-file=.env scripts/testausfuehrung.mjs TGTM2-1 --tests=TGTM2-11 --titel="Testlauf X" --umgebung=Q01 --ausfuehren
//
// Optionen:
//   --tests=K1,K2     nur diese Tests (Standard: alle Tests des Plans mit gültiger Datei)
//   --alle            alle Tests des Plans, auch ohne gültige Datei
//   --titel="…"       Titel der Test Execution (Standard: "Testlauf <Plan-Titel> – <Datum>")
//   --umgebung=X      Xray-Testumgebung (optional)
//   --kein-unterordner  Dateien direkt in den Zielordner statt in <Execution-Key>/
//   --execution=KEY   vorhandene Test Execution fortsetzen (verknüpfen + kopieren, nichts neu anlegen)
//   --ausfuehren      wirklich anlegen und kopieren

// Xray Cloud hat regionale Endpunkte. Ohne XRAY_BASE_URL probiert das Skript sie der Reihe nach.
const XRAY_KANDIDATEN = process.env.XRAY_BASE_URL
  ? [process.env.XRAY_BASE_URL.replace(/\/$/, '')]
  : ['https://xray.cloud.getxray.app/api/v2', 'https://eu.xray.cloud.getxray.app/api/v2',
     'https://us.xray.cloud.getxray.app/api/v2', 'https://au.xray.cloud.getxray.app/api/v2'];
let XRAY = XRAY_KANDIDATEN[0];
const GRAPH = 'https://graph.microsoft.com/v1.0';

// ---------- Argumente & Umgebung ----------
const args = process.argv.slice(2);
const planKey = args.find((a) => !a.startsWith('--'));
const opt = (name) => {
  const a = args.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (!a) return undefined;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
};
if (!planKey) {
  console.error('Aufruf: node --env-file=.env scripts/testausfuehrung.mjs <TEST-PLAN-KEY> [--tests=K1,K2] [--ausfuehren]');
  process.exit(1);
}
const env = (name, fallback) => {
  const v = process.env[name] || fallback;
  if (!v) {
    console.error(`Umgebungsvariable ${name} fehlt (siehe .env.example).`);
    process.exit(1);
  }
  if (/[<>]/.test(v)) {
    console.error(`In der .env steht bei ${name} noch ein Platzhalter (${v}). Bitte den echten Wert eintragen.`);
    process.exit(1);
  }
  return v;
};
const AUSFUEHREN = opt('ausfuehren') === true;
const UNTERORDNER = opt('kein-unterordner') !== true;

// ---------- Jira ----------
const jiraBase = env('JIRA_BASE_URL').replace(/\/$/, '');
const jiraAuth = 'Basic ' + Buffer.from(`${env('JIRA_EMAIL')}:${env('JIRA_API_TOKEN')}`).toString('base64');
async function jira(path) {
  const res = await fetch(jiraBase + path, { headers: { Authorization: jiraAuth, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Jira ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

// ---------- Xray ----------
async function xrayToken() {
  const res = await fetch(`${XRAY}/authenticate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env('XRAY_CLIENT_ID'), client_secret: env('XRAY_CLIENT_SECRET') }),
  });
  if (!res.ok) throw new Error(`Xray authenticate: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}
async function xray(token, query, variables = {}) {
  const res = await fetch(`${XRAY}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`Xray GraphQL: HTTP ${res.status} ${JSON.stringify(body.errors ?? body)}`);
  return body.data;
}

// ---------- Microsoft Graph (SharePoint) ----------
// Entweder ein fertiges Zugriffstoken (z. B. aus dem Graph Explorer, für den ersten Test)
// oder eine App-Registrierung (Client Credentials).
let graphToken = process.env.GRAPH_ACCESS_TOKEN;
async function graphAuth() {
  if (graphToken) return graphToken;
  const tenant = env('GRAPH_TENANT_ID');
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env('GRAPH_CLIENT_ID'),
      client_secret: env('GRAPH_CLIENT_SECRET'),
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new Error(`Graph-Anmeldung: HTTP ${res.status} ${await res.text()}`);
  graphToken = (await res.json()).access_token;
  return graphToken;
}
async function graph(path, init = {}) {
  const res = await fetch(path.startsWith('http') ? path : GRAPH + path, {
    ...init,
    headers: { Authorization: `Bearer ${await graphAuth()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  return res;
}
async function graphJson(path, init) {
  const res = await graph(path, init);
  if (!res.ok) throw Object.assign(new Error(`Graph ${path}: HTTP ${res.status} ${await res.text()}`), { status: res.status });
  return res.json();
}
// Freigabelink → driveItem (https://learn.microsoft.com/graph/api/shares-get)
const shareId = (url) => 'u!' + Buffer.from(url).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
const encPath = (p) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');

// Ersten SharePoint-Link aus dem Feld "Daten" holen. Das Feld kann Text, Markdown [x](url)
// oder Jira-Wiki [x|url] enthalten.
function linkAusDaten(data) {
  const m = (data ?? '').match(/https:\/\/[^\s|\]\)"'<>]*sharepoint\.com[^\s|\]\)"'<>]*/i);
  return m?.[0];
}

const heute = new Date().toLocaleDateString('de-DE');
const kurz = (s, n = 70) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// =====================================================================
console.log(AUSFUEHREN ? '▶ AUSFÜHREN – es wird angelegt und kopiert.\n' : '○ TROCKENLAUF – es wird nichts verändert (mit --ausfuehren wirklich ausführen).\n');

// 1. Jira: Nutzer und Plan
const me = await jira('/rest/api/3/myself');
console.log(`✔ Jira: angemeldet als ${me.displayName}`);
const plan = await jira(`/rest/api/3/issue/${encodeURIComponent(planKey)}?fields=summary,issuetype,project,fixVersions`);
console.log(`✔ Jira: ${plan.key} · Typ "${plan.fields.issuetype.name}" · ${plan.fields.summary}`);
if (!/plan/i.test(plan.fields.issuetype.name)) {
  console.error(`\n${plan.key} ist ein "${plan.fields.issuetype.name}", kein Test Plan. Bitte den Key eines Test Plans angeben.`);
  try {
    const r = await fetch(`${jiraBase}/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Authorization: jiraAuth, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql: `project = ${plan.fields.project.key} AND issuetype = "Test Plan" ORDER BY updated DESC`, fields: ['summary'], maxResults: 20 }),
    });
    const plaene = r.ok ? (await r.json()).issues ?? [] : [];
    if (plaene.length) {
      console.error(`Test Plans im Projekt ${plan.fields.project.key}:`);
      for (const i of plaene) console.error(`  ${i.key.padEnd(12)} ${kurz(i.fields.summary)}`);
    } else console.error(`Im Projekt ${plan.fields.project.key} wurden keine Vorgänge vom Typ "Test Plan" gefunden.`);
  } catch { /* nur Hilfe, Fehler hier ignorieren */ }
  process.exit(1);
}

// 2. Xray: Tests des Plans mit Schritten (seitenweise, je 100)
// Region ermitteln: anmelden und eine kleine Abfrage stellen, bis eine Region antwortet.
let token;
for (const basis of XRAY_KANDIDATEN) {
  XRAY = basis;
  try {
    token = await xrayToken();
    await xray(token, 'query($jql: String) { getTestPlans(jql: $jql, limit: 1) { total } }', { jql: `key = ${plan.key}` });
    break;
  } catch (e) {
    token = undefined;
    if (!/another region|401|403/i.test(e.message) || basis === XRAY_KANDIDATEN.at(-1)) throw e;
  }
}
console.log(`✔ Xray: Zugriffstoken erhalten · ${XRAY}${process.env.XRAY_BASE_URL ? '' : `  (Tipp: XRAY_BASE_URL=${XRAY} in .env eintragen)`}`);
const tests = [];
let planIssueId;
for (let start = 0; ; start += 100) {
  const d = await xray(token, `query($jql: String, $start: Int) {
    getTestPlans(jql: $jql, limit: 1) {
      results {
        issueId
        tests(start: $start, limit: 100) {
          total
          results { issueId jira(fields: ["key", "summary"]) testType { name } steps { id action data } }
        }
      }
    }
  }`, { jql: `key = ${plan.key}`, start });
  const p = d.getTestPlans.results[0];
  if (!p) throw new Error('Xray kennt diesen Vorgang nicht als Test Plan.');
  planIssueId = p.issueId;
  tests.push(...p.tests.results);
  if (tests.length >= p.tests.total || p.tests.results.length === 0) break;
}
console.log(`✔ Xray: ${tests.length} Tests im Plan\n`);

// 3. Zielordner auflösen (fest vorgegeben, über Site + Pfad)
const spHost = env('SP_HOST');
const spSite = env('SP_SITE_PATH');
const spOrdner = env('SP_ZIEL_ORDNER');
const site = await graphJson(`/sites/${spHost}:${spSite}`);
const drive = await graphJson(`/sites/${site.id}/drive`);
const ziel = await graphJson(`/drives/${drive.id}/root:/${encPath(spOrdner)}`);
if (!ziel.folder) throw new Error(`Zielpfad ist kein Ordner: ${spOrdner}`);
console.log(`✔ SharePoint: Zielordner gefunden · ${drive.name}/${spOrdner}`);

// 4. Je Test: Link aus Schritt 1 (Daten) lesen und Datei prüfen
const zeilen = [];
for (const t of tests) {
  const s1 = t.steps?.[0];
  const link = linkAusDaten(s1?.data);
  const z = { t, key: t.jira.key, summary: t.jira.summary, link, check: 'missing-link' };
  if (link) {
    try {
      const item = await graphJson(`/shares/${shareId(link)}/driveItem`);
      if (item.file) Object.assign(z, { check: 'found', item });
      else z.check = 'kein-datei';
    } catch (e) {
      z.check = e.status === 404 ? 'not-found' : `fehler (${e.status ?? e.message})`;
    }
  }
  zeilen.push(z);
}
const symbol = { found: '✅', 'not-found': '❌', 'missing-link': '⚠️ ', 'kein-datei': '⚠️ ' };
for (const z of zeilen) {
  console.log(`  ${symbol[z.check] ?? '❗'} ${z.key.padEnd(12)} ${kurz(z.summary, 45).padEnd(45)} ${z.item?.name ?? z.check}`);
}

// 5. Auswahl
const wunsch = typeof opt('tests') === 'string' ? opt('tests').split(',').map((s) => s.trim().toUpperCase()) : null;
if (wunsch) {
  const unbekannt = wunsch.filter((k) => !zeilen.some((z) => z.key === k));
  if (unbekannt.length) throw new Error(`Nicht im Plan: ${unbekannt.join(', ')}`);
}
const auswahl = zeilen.filter((z) => (wunsch ? wunsch.includes(z.key) : opt('alle') === true || z.check === 'found'));
if (!auswahl.length) throw new Error('Keine Tests ausgewählt.');

const titel = typeof opt('titel') === 'string' ? opt('titel') : `Testlauf ${plan.fields.summary} – ${heute}`;
const umgebung = typeof opt('umgebung') === 'string' ? opt('umgebung') : undefined;
const zuKopieren = auswahl.filter((z) => z.check === 'found');
console.log(`\nAusgewählt: ${auswahl.length} Tests, davon ${zuKopieren.length} mit Datei`);
console.log(`Titel:      ${titel}${umgebung ? `\nUmgebung:   ${umgebung}` : ''}`);
console.log(`Ablage:     ${spOrdner}/${UNTERORDNER ? '<Execution-Key>/' : ''}<Test-Key>_<Originalname>`);

if (!AUSFUEHREN) {
  console.log('\nTrockenlauf beendet. Mit --ausfuehren wirklich anlegen und kopieren.');
  process.exit(0);
}

// 6. Test Execution anlegen (oder mit --execution eine vorhandene fortsetzen) und mit dem Plan verknüpfen
let te, teKey;
const vorhandene = typeof opt('execution') === 'string' ? opt('execution').trim().toUpperCase() : null;
if (vorhandene) {
  const issue = await jira(`/rest/api/3/issue/${encodeURIComponent(vorhandene)}?fields=issuetype`);
  if (!/execution/i.test(issue.fields.issuetype.name)) throw new Error(`${vorhandene} ist keine Test Execution (Typ "${issue.fields.issuetype.name}").`);
  te = { issueId: issue.id };
  teKey = issue.key;
  console.log(`\n✔ Xray: vorhandene Test Execution ${teKey} wird fortgesetzt`);
} else {
  const fields = { summary: titel, project: { key: plan.fields.project.key } };
  if (plan.fields.fixVersions?.length) fields.fixVersions = plan.fields.fixVersions.map((v) => ({ id: v.id }));
  const neu = await xray(token, `mutation($testIssueIds: [String], $testEnvironments: [String], $jira: JSON!) {
    createTestExecution(testIssueIds: $testIssueIds, testEnvironments: $testEnvironments, jira: $jira) {
      testExecution { issueId jira(fields: ["key"]) }
      warnings
    }
  }`, { testIssueIds: auswahl.map((z) => z.t.issueId), testEnvironments: umgebung ? [umgebung] : [], jira: { fields } });
  te = neu.createTestExecution.testExecution;
  teKey = te.jira.key;
  console.log(`\n✔ Xray: Test Execution ${teKey} angelegt`);
  for (const w of neu.createTestExecution.warnings ?? []) console.log(`  ⚠️ ${w}`);
}

// Ab hier bricht ein Fehler nicht mehr alles ab: die Execution existiert bereits.
const hinweis = `Fortsetzen mit: node --env-file=.env scripts/testausfuehrung.mjs ${plan.key}${wunsch ? ` --tests=${wunsch.join(',')}` : ''} --execution=${teKey} --ausfuehren`;
try {
  const verkn = await xray(token, `mutation($issueId: String!, $ids: [String]!) {
    addTestExecutionsToTestPlan(issueId: $issueId, testExecIssueIds: $ids) { addedTestExecutions warning }
  }`, { issueId: planIssueId, ids: [te.issueId] });
  const w = verkn.addTestExecutionsToTestPlan.warning;
  console.log(`✔ Xray: mit Test Plan ${plan.key} verknüpft${w ? ` (⚠️ ${w})` : ''}`);
} catch (e) {
  console.log(`❌ Xray: Verknüpfen mit ${plan.key} fehlgeschlagen – ${e.message}\n   ${hinweis}`);
}

// 7. Unterordner anlegen (vorhandenen weiterverwenden)
let zielId = ziel.id;
if (UNTERORDNER) {
  const res = await graph(`/drives/${drive.id}/items/${ziel.id}/children`, {
    method: 'POST',
    body: JSON.stringify({ name: teKey, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
  });
  if (res.ok) zielId = (await res.json()).id;
  else if (res.status === 409) zielId = (await graphJson(`/drives/${drive.id}/items/${ziel.id}:/${encodeURIComponent(teKey)}`)).id;
  else {
    console.log(`❌ SharePoint: Unterordner anlegen fehlgeschlagen – HTTP ${res.status} ${await res.text()}\n   ${hinweis}`);
    process.exit(1);
  }
  console.log(`✔ SharePoint: Unterordner ${teKey}/ bereit`);
}

// 8. Dateien kopieren (Graph kopiert asynchron: 202 + Monitor-URL)
let ok = 0;
for (const z of zuKopieren) {
  const name = `${z.key}_${z.item.name}`;
  try {
    const res = await graph(`/drives/${z.item.parentReference.driveId}/items/${z.item.id}/copy?@microsoft.graph.conflictBehavior=rename`, {
      method: 'POST',
      body: JSON.stringify({ parentReference: { driveId: drive.id, id: zielId }, name }),
    });
    if (res.status !== 202) throw new Error(`HTTP ${res.status} ${await res.text()}`);
    const monitor = res.headers.get('location');
    let status = 'inProgress';
    for (let i = 0; i < 30 && monitor && !['completed', 'failed'].includes(status); i++) {
      await new Promise((r) => setTimeout(r, 1000));
      status = (await (await fetch(monitor)).json()).status; // Monitor-URL braucht keine Anmeldung
    }
    if (status === 'failed') throw new Error('Kopieren fehlgeschlagen');
    console.log(`  ✅ ${z.key.padEnd(12)} → ${UNTERORDNER ? teKey + '/' : ''}${name}${status === 'completed' ? '' : ' (läuft noch)'}`);
    ok++;
  } catch (e) {
    console.log(`  ❌ ${z.key.padEnd(12)} ${e.message}`);
  }
}
if (ok < zuKopieren.length) console.log(`   ${hinweis}`);
for (const z of auswahl.filter((z) => z.check !== 'found')) console.log(`  ⏭  ${z.key.padEnd(12)} übersprungen (${z.check})`);

console.log(`\nFertig: ${teKey} · ${ok}/${zuKopieren.length} Dateien kopiert · ${jiraBase}/browse/${teKey}`);
