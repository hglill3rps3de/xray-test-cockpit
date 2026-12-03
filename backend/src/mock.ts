import { runStatusAusSchritten } from './status.js';
import { kopfAnfuegen, zeitstempel } from './kopf.js';
import { zielordnerAnzeige, config } from './config.js';
import { ApiFehler } from './fehler.js';
import type { Dienst } from './dienst.js';
import { downloadPfad, keyAus } from './dienst.js';
import { ediAnpassen, zusammenfassung } from './edi.js';
import { verlaufJeTest } from './overlay.js';
import type { ExecDetail, PlanDetail, RunZeile, TestZeile } from './types.js';

// Demo-Modus (MOCK=1): Beispieldaten im Speicher, keine Verbindung zu Jira, Xray oder SharePoint.

const SP = 'https://kunde.sharepoint.com/sites/EDI-Test/Testdateien/';
const t = (n: number, summary: string, datei: string | null, check: TestZeile['check']): TestZeile => ({
  issueId: String(10000 + n),
  key: `TGTM2-${n}`,
  summary,
  link: datei ? SP + datei : undefined,
  check,
  dateiName: check === 'found' ? datei! : undefined,
  dateiUrl: check === 'found' ? SP + datei : undefined,
});
const TESTS: TestZeile[] = [
  t(11, 'Rechnung Standardfall, 1 Position', 'INVOIC_standard_1pos.edi', 'found'),
  t(12, 'Rechnung mit 25 Positionen', 'INVOIC_25pos.edi', 'found'),
  t(13, 'Rechnung mit Rabattstaffel', 'INVOIC_rabatt.edi', 'found'),
  t(14, 'Rechnung ohne Steuernummer (Fehlerfall)', 'INVOIC_ohne_ustid.edi', 'found'),
  t(15, 'Rechnung Fremdwährung CHF', 'INVOIC_chf.edi', 'not-found'),
  t(16, 'Sammelrechnung mehrere Lieferscheine', null, 'missing-link'),
  t(17, 'Rechnung Milchgeld Erzeuger', 'INVOIC_milchgeld.edi', 'found'),
  t(18, 'Rechnung mit Zuschlag Transport', 'INVOIC_zuschlag.edi', 'found'),
];
const schritte = (z: TestZeile, status: string) => [
  { action: 'EDI-Testdatei bereitstellen', data: z.link ?? '', result: 'Datei liegt auf SharePoint', status: z.check === 'found' ? 'PASSED' : 'TO DO' },
  { action: 'Datei an Testausführung übergeben', data: '', result: 'Übergabe quittiert', status: status === 'TO DO' ? 'TO DO' : 'PASSED' },
  { action: 'IDoc in SAP prüfen (WE02)', data: 'Nachrichtentyp INVOIC', result: 'IDoc-Status 53', status },
  { action: 'Abrechnungsbeleg prüfen', data: '', result: 'Beleg mit korrekten Beträgen angelegt', status: status === 'PASSED' ? 'PASSED' : 'TO DO' },
];
let runZaehler = 0;
const run = (z: TestZeile, status: string, finishedOn?: string): RunZeile => ({
  ...z, runId: `run-${++runZaehler}`, status, kommentar: '', finishedOn,
  steps: schritte(z, status).map((st, i) => ({ ...st, id: `run-${runZaehler}-s${i + 1}`, kommentar: '', istErgebnis: '' })),
});

/** Status eines Runs aus den Schritten ableiten (wie Xray Cloud). */
const abgeleitet = (r: RunZeile) => runStatusAusSchritten(r.steps.map((x) => x.status)) ?? r.status;
function runFinden(runId: string) {
  for (const e of Object.values(executions)) {
    const r = e.runs.find((x) => x.runId === runId);
    if (r) return r;
  }
  throw new ApiFehler('Xray', 404, 'Test Run nicht gefunden.');
}

const plaene: Record<string, PlanDetail> = {
  'TGTM2-3': { key: 'TGTM2-3', issueId: '10003', summary: 'Release 2026.12 – EDI Abrechnung', projekt: 'TGTM2', fixVersions: ['2026.12'], tests: TESTS, executions: [] },
};
const executions: Record<string, ExecDetail & { plan: string; updated: string; erstellt: string }> = {
  'TGTM2-6': {
    key: 'TGTM2-6', plan: 'TGTM2-3', summary: 'Testlauf INVOIC Abrechnung – Sprint 47', status: 'Erledigt', fixVersions: ['2026.12'], umgebungen: ['SAP Q01'], updated: '2026-11-20T11:02:00Z', erstellt: '2026-11-16T18:29:00Z',
    runs: [
      run(TESTS[0], 'PASSED', '2026-11-20T10:14:00Z'), run(TESTS[1], 'PASSED', '2026-11-20T10:31:00Z'), run(TESTS[2], 'FAILED', '2026-11-20T11:02:00Z'),
      run(TESTS[3], 'FAILED', '2026-11-20T11:20:00Z'), run(TESTS[4], 'FAILED', '2026-11-20T11:25:00Z'), run(TESTS[7], 'PASSED', '2026-11-19T15:20:00Z'),
    ],
  },
  'TGTM2-7': {
    key: 'TGTM2-7', plan: 'TGTM2-3', summary: 'Wiederholung Fehlschläge – 1. Runde', status: 'Erledigt', fixVersions: ['2026.12'], umgebungen: ['SAP Q01'], updated: '2026-11-23T17:30:00Z', erstellt: '2026-11-23T17:28:00Z',
    runs: [run(TESTS[2], 'PASSED', '2026-11-23T17:30:00Z'), run(TESTS[3], 'FAILED', '2026-11-23T17:32:00Z'), run(TESTS[4], 'FAILED', '2026-11-23T17:35:00Z')],
  },
  'TGTM2-13': {
    key: 'TGTM2-13', plan: 'TGTM2-3', summary: 'Wiederholung Fehlschläge – 2. Runde', status: 'In Arbeit', fixVersions: ['2026.12'], umgebungen: ['SAP Q01'], updated: '2026-11-30T09:10:00Z', erstellt: '2026-11-30T09:00:00Z',
    runs: [{ ...run(TESTS[3], 'EXECUTING'), kommentar: '[30.11.2026 10:15 · Demo-Nutzer] Beleg Status: in Prüfung\n\n[30.11.2026 09:40 · Demo-Nutzer] Kommentar: Warte auf Rückmeldung Buchhaltung\n\n[30.11.2026 09:30 · Demo-Nutzer] IDoc: 0000000123456\n\n[30.11.2026 09:20 · Demo-Nutzer] Datum: 2026-11-30\n\nPaket OSIS Nummer: 880112' }, run(TESTS[6], 'TO DO')],
  },
};
let naechste = 25;

// Synthetische EDI-Beispieldatei für den Demo-Modus (keine echten Daten).
const BEISPIEL_EDI = Buffer.from(
  "UNA:+.? 'UNB+UNOC:3+4000000000001:14+4000000000002:14+260616:1800+358'" +
    "UNH+1+INVOIC:D:01B:UN:EAN010'BGM+380+261891+9'DTM+137:20260616:102'" +
    "NAD+BY+4000000000003::9++Testmarkt K\u00f6ln GmbH+Musterstra\u00dfe 1+K\u00f6ln++50668+DE'" +
    "LIN+10000++4000000000010:SRV'QTY+47:10.00:PCE'MOA+203:60.00'UNT+8+1'UNZ+1+358'",
  'latin1',
);
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

function planMitExecs(key: string): PlanDetail {
  const p = plaene[key];
  if (!p) throw new ApiFehler('Jira', 404, 'Vorgang nicht gefunden oder keine Berechtigung.');
  const execs = Object.values(executions).filter((e) => e.plan === key);
  const verlauf = verlaufJeTest(
    execs.map((e) => ({ key: e.key, erstellt: e.erstellt, runs: e.runs.map((r) => ({ testIssueId: r.issueId, status: r.status, startedOn: r.startedOn, finishedOn: r.finishedOn, runId: r.runId, kommentar: r.kommentar })) })),
  );
  return {
    ...p,
    tests: p.tests.map((t) => ({ ...t, verlauf: verlauf.get(t.issueId) ?? [] })),
    executions: execs
      .sort((a, b) => b.erstellt.localeCompare(a.erstellt))
      .map((e) => ({ key: e.key, summary: e.summary, status: e.status, updated: e.updated, erstellt: e.erstellt })),
  };
}

export const mockDienst: Dienst = {
  async status() {
    return {
      mock: true,
      jiraBaseUrl: 'https://demo.atlassian.net',
      jira: { ok: true, nutzer: 'Demo-Nutzer', email: 'demo@beispiel.de', quelle: 'env' },
      xray: { ok: true, region: 'EU', clientIdMaskiert: 'DEMO…0001', quelle: 'env' },
      graph: { konfiguriert: true, art: 'app' },
      zielordner: zielordnerAnzeige(),
    };
  },
  async jiraSetzen() { await warte(300); },
  async xraySetzen() { await warte(300); },
  async suche(_s, q, nurPlaene) {
    await warte(150);
    const key = keyAus(q);
    const alle = [
      ...Object.values(plaene).map((p) => ({ key: p.key, typ: 'Test Plan', summary: p.summary, status: 'Offen', fixVersions: p.fixVersions, updated: '2026-11-17T09:00:00Z' })),
      ...Object.values(executions).map((e) => ({ key: e.key, typ: 'Test Execution', summary: e.summary, status: e.status, fixVersions: e.fixVersions, updated: e.updated })),
    ];
    return alle
            .filter((x) => !nurPlaene || x.typ === 'Test Plan')
      .filter((x) => (key ? x.key === key : !q.trim() || x.summary.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));
  },
  async plan(_s, key) {
    await warte(400);
    if (executions[key]) throw new ApiFehler('Cockpit', 400, `${key} ist ein "Test Execution", kein Test Plan.`);
    return planMitExecs(key);
  },
  async execution(_s, key) {
    await warte(300);
    const e = executions[key];
    if (!e) throw new ApiFehler('Jira', 404, 'Vorgang nicht gefunden oder keine Berechtigung.');
    return e;
  },
  async ausfuehren(_s, planKey, a) {
    await warte(1200);
    const p = planMitExecs(planKey);
    const auswahl = p.tests.filter((x) => a.testKeys.includes(x.key));
    if (!auswahl.length) throw new ApiFehler('Cockpit', 400, 'Keine Tests ausgewählt.');
    const key = `TGTM2-${naechste++}`;
    executions[key] = {
      key, plan: planKey, summary: a.titel, status: 'Offen', fixVersions: p.fixVersions, umgebungen: a.umgebung ? [a.umgebung] : [],
      updated: new Date().toISOString(), erstellt: new Date().toISOString(), runs: auswahl.map((z) => run(z, 'TO DO')),
    };
    const zielPfad = `${config.sharepoint.zielOrdner}${a.unterordner ? '/' + key : ''}`;
    return {
      executionKey: key,
      zielPfad,
      protokoll: [
        { system: 'Xray', status: 'ok', text: `Test Execution ${key} mit ${auswahl.length} Tests angelegt` },
        { system: 'Xray', status: 'ok', text: `Mit Test Plan ${planKey} verknüpft` },
        ...(a.unterordner ? [{ system: 'SharePoint' as const, status: 'ok' as const, text: `Unterordner ${key}/ bereit` }] : []),
        ...auswahl.map((z) =>
          z.check === 'found'
            ? { system: 'SharePoint' as const, status: 'ok' as const, text: `${z.key}: Datei angepasst und abgelegt`, detail: `${zielPfad}/${z.key}_${z.dateiName} · ${zusammenfassung(ediAnpassen(BEISPIEL_EDI, { planKey, executionKey: key }))}`, download: downloadPfad(planKey, key, z.key) }
            : { system: 'SharePoint' as const, status: 'uebersprungen' as const, text: `${z.key}: ${z.check === 'missing-link' ? 'kein Link in Schritt 1' : 'Datei nicht gefunden'} – nicht kopiert` },
        ),
      ],
    };
  },
  async statusWerte() {
    return {
      run: [{ name: 'TO DO' }, { name: 'EXECUTING' }, { name: 'PASSED', final: true }, { name: 'FAILED', final: true }, { name: 'ABORTED', final: true }],
      schritt: [{ name: 'TO DO' }, { name: 'EXECUTING' }, { name: 'PASSED' }, { name: 'FAILED' }],
    };
  },
  async runStatus(_s, runId, status) {
    await warte(200);
    const r = runFinden(runId);
    r.status = status;
    r.startedOn ??= new Date().toISOString();
    if (['PASSED', 'FAILED', 'ABORTED'].includes(status)) r.finishedOn = new Date().toISOString();
    return { status: r.status, startedOn: r.startedOn, finishedOn: r.finishedOn };
  },
  async runKommentar(_s, runId, kommentar) {
    await warte(200);
    runFinden(runId).kommentar = kommentar;
  },
  async kopfEintrag(_s, runId, feld, wert) {
    await warte(200);
    const r = runFinden(runId);
    r.kommentar = kopfAnfuegen(r.kommentar, feld, wert, zeitstempel(), 'Demo-Nutzer');
    return { kommentar: r.kommentar };
  },
  async schritt(_s, runId, stepId, a) {
    await warte(200);
    const r = runFinden(runId);
    const st = r.steps.find((x) => x.id === stepId);
    if (!st) throw new ApiFehler('Xray', 404, 'Schritt nicht gefunden.');
    if (a.status !== undefined) st.status = a.status;
    if (a.kommentar !== undefined) st.kommentar = a.kommentar;
    if (a.istErgebnis !== undefined) st.istErgebnis = a.istErgebnis;
    if (a.status !== undefined) {
      r.status = abgeleitet(r);
      r.startedOn ??= new Date().toISOString();
      if (['PASSED', 'FAILED'].includes(r.status)) r.finishedOn = new Date().toISOString();
    }
    return { status: r.status, startedOn: r.startedOn, finishedOn: r.finishedOn, warnungen: [] };
  },
  async dateiAngepasst(_s, planKey, executionKey, testKey) {
    const z = TESTS.find((x) => x.key === testKey);
    if (!z?.dateiName) throw new ApiFehler('Cockpit', 404, `${testKey}: keine Datei.`);
    return { name: `${testKey}_${z.dateiName}`, inhalt: ediAnpassen(BEISPIEL_EDI, { planKey, executionKey }).inhalt };
  },
};
