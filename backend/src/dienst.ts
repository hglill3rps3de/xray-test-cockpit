import { runStatusAusSchritten } from './status.js';
import { kopfAnfuegen, zeitstempel, type KopfFeldId } from './kopf.js';
import { config, zielordnerAnzeige } from './config.js';
import { ediAnpassen, zusammenfassung } from './edi.js';
import { ApiFehler, mitLimit } from './fehler.js';
import { Jira } from './jira.js';
import * as sp from './sharepoint.js';
import { envJiraNutzerMerken, jiraFuer, maskiert, Sitzung, xrayFuer } from './sitzung.js';
import type {
  RunZeile, SchrittAenderung, StatusWerte,
  AusfuehrenAuftrag, AusfuehrenErgebnis, ExecDetail, PlanDetail, ProtokollEintrag, SuchTreffer, TestZeile, ZugangStatus,
} from './types.js';
import { verlaufJeTest } from './overlay.js';
import {
  executionAnlegen, executionLesen, linkAusDaten, mitPlanVerknuepfen, planLesen, runKommentarLesen, runKommentarSetzen, runsDerExecutions, runStatusLesen,
  runStatusSetzen, schrittSetzen, statusWerte, Xray,
} from './xray.js';

// Schnittstelle, die das Backend dem Frontend anbietet. Es gibt eine echte Umsetzung (hier)
// und eine mit Beispieldaten (mock.ts, MOCK=1).
export interface Dienst {
  status(s: Sitzung): Promise<ZugangStatus>;
  jiraSetzen(s: Sitzung, email: string, token: string): Promise<void>;
  xraySetzen(s: Sitzung, clientId: string, clientSecret: string): Promise<void>;
  suche(s: Sitzung, q: string, nurPlaene?: boolean): Promise<SuchTreffer[]>;
  plan(s: Sitzung, key: string): Promise<PlanDetail>;
  execution(s: Sitzung, key: string): Promise<ExecDetail>;
  ausfuehren(s: Sitzung, planKey: string, a: AusfuehrenAuftrag): Promise<AusfuehrenErgebnis>;
  /** Testdatei laden und für Plan + Execution anpassen (BGM, UNB, UNZ). */
  dateiAngepasst(s: Sitzung, planKey: string, executionKey: string, testKey: string): Promise<{ name: string; inhalt: Buffer }>;
  // Durchführung: Dokumentation in den Test Run in Xray zurückschreiben
  statusWerte(s: Sitzung): Promise<StatusWerte>;
  runStatus(s: Sitzung, runId: string, status: string): Promise<RunStand>;
  runKommentar(s: Sitzung, runId: string, kommentar: string): Promise<void>;
  /** Angabe zum Testlauf als neuen Eintrag mit Zeitstempel oben in den Run-Kommentar schreiben; liefert den neuen Kommentar. */
  kopfEintrag(s: Sitzung, runId: string, feld: KopfFeldId, wert: string): Promise<{ kommentar: string }>;
  schritt(s: Sitzung, runId: string, stepId: string, a: SchrittAenderung): Promise<RunStand & { warnungen: string[] }>;
}

/** Stand eines Test Runs nach einer Änderung (Xray leitet den Status ggf. aus den Schritten ab). */
export type RunStand = Pick<RunZeile, 'status' | 'startedOn' | 'finishedOn'>;

export const downloadPfad = (planKey: string, execKey: string, testKey: string) =>
  `/api/plans/${planKey}/executions/${execKey}/dateien/${testKey}`;

const KEY = /\b([A-Z][A-Z0-9_]+-\d+)\b/i;
export const keyAus = (text: string) => text.match(KEY)?.[1]?.toUpperCase();

function brauchtJira(s: Sitzung) {
  const j = jiraFuer(s);
  if (!j) throw new ApiFehler('Cockpit', 428, 'Kein Jira-Zugang hinterlegt. Bitte in den Einstellungen eintragen.');
  return j.client;
}
function brauchtXray(s: Sitzung) {
  const x = xrayFuer(s);
  if (!x) throw new ApiFehler('Cockpit', 428, 'Kein Xray-Zugang hinterlegt. Bitte in den Einstellungen eintragen.');
  return x.client;
}

/** Link aus Schritt 1 lesen und Datei auf SharePoint prüfen. */
async function dateiPruefen(t: { issueId: string; key: string; summary: string; daten?: string }): Promise<TestZeile> {
  const link = linkAusDaten(t.daten);
  const z: TestZeile = { issueId: t.issueId, key: t.key, summary: t.summary, link, check: link ? 'unchecked' : 'missing-link' };
  if (!link || !sp.graphKonfiguriert()) return z;
  try {
    const item = await sp.dateiZuLink(link);
    if (item.file) Object.assign(z, { check: 'found', dateiName: item.name, dateiUrl: item.webUrl });
    else Object.assign(z, { check: 'fehler', checkFehler: 'Link zeigt auf einen Ordner, nicht auf eine Datei.' });
  } catch (e) {
    const status = e instanceof ApiFehler ? e.status : 0;
    if (status === 404) z.check = 'not-found';
    else Object.assign(z, { check: 'fehler', checkFehler: (e as Error).message });
  }
  return z;
}

export const echterDienst: Dienst = {
  async status(s) {
    const j = jiraFuer(s);
    const x = xrayFuer(s);
    let jiraOk = false;
    let nutzer = j?.nutzer;
    if (j) {
      try {
        nutzer = (await j.client.ich()).displayName;
        if (j.quelle === 'env') envJiraNutzerMerken(nutzer);
        jiraOk = true;
      } catch { /* Status zeigt "nicht ok" */ }
    }
    let xrayOk = false;
    if (x) {
      try {
        await x.client.bereit();
        xrayOk = true;
      } catch { /* dito */ }
    }
    return {
      mock: false,
      jiraBaseUrl: config.jiraBaseUrl,
      jira: { ok: jiraOk, nutzer, email: j?.email, quelle: j?.quelle },
      xray: { ok: xrayOk, region: x?.client.region, clientIdMaskiert: x ? maskiert(x.clientId) : undefined, quelle: x?.quelle },
      graph: { konfiguriert: sp.graphKonfiguriert(), art: sp.graphArt() },
      zielordner: zielordnerAnzeige(),
    };
  },

  async jiraSetzen(s, email, token) {
    if (!config.jiraBaseUrl) throw new ApiFehler('Cockpit', 500, 'JIRA_BASE_URL ist im Backend nicht gesetzt (.env).');
    const ich = await new Jira({ baseUrl: config.jiraBaseUrl, email, token }).ich();
    s.jira = { email, token, nutzer: ich.displayName };
  },

  async xraySetzen(s, clientId, clientSecret) {
    const client = new Xray({ clientId, clientSecret, basis: config.xrayBaseUrl });
    await client.bereit();
    s.xray = { clientId, client };
  },

  async suche(s, q, nurPlaene) {
    const jira = brauchtJira(s);
    const key = keyAus(q);
    const teile = [nurPlaene ? 'issuetype = "Test Plan"' : 'issuetype in ("Test Plan", "Test Execution")'];
    if (key) teile.push(`key = ${key}`);
    else if (q.trim()) teile.push(`text ~ "${q.trim().replace(/["\\]/g, ' ')}*"`);
    const r = await jira.suche(`${teile.join(' AND ')} ORDER BY updated DESC`, 100);
    return r.issues.map((i) => ({
      key: i.key,
      typ: i.fields.issuetype.name,
      summary: i.fields.summary,
      status: i.fields.status.name,
      fixVersions: (i.fields.fixVersions ?? []).map((v) => v.name),
      updated: i.fields.updated,
    }));
  },

  async plan(s, key) {
    const jira = brauchtJira(s);
    const xray = brauchtXray(s);
    const v = await jira.vorgang(key);
    if (!/plan/i.test(v.fields.issuetype.name)) throw new ApiFehler('Cockpit', 400, `${v.key} ist ein "${v.fields.issuetype.name}", kein Test Plan.`);
    const p = await planLesen(xray, v.key);
    // Runs aller Executions des Plans laden; je Test zählt die zuletzt angelegte Execution.
    const runs = await runsDerExecutions(xray, p.executions.map((e) => e.issueId));
    const verlauf = verlaufJeTest(
      p.executions.map((e) => ({
        key: e.jira.key,
        erstellt: e.jira.created,
        runs: runs
          .filter((r) => r.testExecution.issueId === e.issueId)
          .map((r) => ({ testIssueId: r.test.issueId, status: r.status.name, startedOn: r.startedOn, finishedOn: r.finishedOn, runId: r.id, kommentar: r.comment })),
      })),
    );
    const tests = await mitLimit(p.tests, 6, async (t) => ({
      ...(await dateiPruefen({ issueId: t.issueId, key: t.jira.key, summary: t.jira.summary, daten: t.steps?.[0]?.data })),
      verlauf: verlauf.get(t.issueId) ?? [],
    }));
    return {
      key: v.key,
      issueId: p.issueId,
      summary: v.fields.summary,
      projekt: v.fields.project.key,
      fixVersions: (v.fields.fixVersions ?? []).map((f) => f.name),
      tests,
      executions: p.executions
        .map((e) => ({ key: e.jira.key, summary: e.jira.summary, status: e.jira.status?.name ?? '', updated: e.jira.updated, erstellt: e.jira.created }))
        .sort((a, b) => (b.erstellt ?? '').localeCompare(a.erstellt ?? '')),
    };
  },

  async execution(s, key) {
    const jira = brauchtJira(s);
    const xray = brauchtXray(s);
    const v = await jira.vorgang(key);
    if (!/execution/i.test(v.fields.issuetype.name)) throw new ApiFehler('Cockpit', 400, `${v.key} ist ein "${v.fields.issuetype.name}", keine Test Execution.`);
    const e = await executionLesen(xray, v.key);
    const runs = await mitLimit(e.runs, 6, async (r) => ({
      ...(await dateiPruefen({ issueId: r.test.issueId, key: r.test.jira.key, summary: r.test.jira.summary, daten: r.steps?.[0]?.data })),
      runId: r.id,
      status: r.status.name,
      kommentar: r.comment ?? '',
      startedOn: r.startedOn,
      finishedOn: r.finishedOn,
      steps: (r.steps ?? []).map((st) => ({
        id: st.id, action: st.action, data: st.data, result: st.result, status: st.status?.name, kommentar: st.comment ?? '', istErgebnis: st.actualResult ?? '',
      })),
    }));
    return {
      key: v.key,
      summary: v.fields.summary,
      status: v.fields.status.name,
      fixVersions: (v.fields.fixVersions ?? []).map((f) => f.name),
      umgebungen: e.umgebungen,
      runs,
    };
  },

  async ausfuehren(s, planKey, a) {
    const jira = brauchtJira(s);
    const xray = brauchtXray(s);
    const protokoll: ProtokollEintrag[] = [];
    const v = await jira.vorgang(planKey);
    const p = await planLesen(xray, v.key);
    const auswahl = p.tests.filter((t) => a.testKeys.includes(t.jira.key));
    if (!auswahl.length) throw new ApiFehler('Cockpit', 400, 'Keine Tests ausgewählt.');

    // 1. Test Execution anlegen – schlägt das fehl, passiert nichts weiter.
    const neu = await executionAnlegen(xray, {
      projekt: v.fields.project.key,
      titel: a.titel,
      testIssueIds: auswahl.map((t) => t.issueId),
      umgebung: a.umgebung,
      fixVersionIds: (v.fields.fixVersions ?? []).map((f) => f.id),
    });
    const teKey = neu.testExecution.jira.key;
    protokoll.push({ system: 'Xray', status: 'ok', text: `Test Execution ${teKey} mit ${auswahl.length} Tests angelegt` });
    for (const w of neu.warnings ?? []) protokoll.push({ system: 'Xray', status: 'warnung', text: w });

    // 2. Mit dem Plan verknüpfen
    try {
      const r = await mitPlanVerknuepfen(xray, p.issueId, neu.testExecution.issueId);
      protokoll.push({ system: 'Xray', status: r.warning ? 'warnung' : 'ok', text: `Mit Test Plan ${v.key} verknüpft`, detail: r.warning });
    } catch (e) {
      protokoll.push({ system: 'Xray', status: 'fehler', text: `Verknüpfen mit ${v.key} fehlgeschlagen`, detail: (e as Error).message });
    }

    // 3. Dateien prüfen, Zielordner vorbereiten, kopieren
    const zeilen = await mitLimit(auswahl, 6, (t) => dateiPruefen({ issueId: t.issueId, key: t.jira.key, summary: t.jira.summary, daten: t.steps?.[0]?.data }));
    const zielPfad = `${config.sharepoint.zielOrdner}${a.unterordner ? '/' + teKey : ''}`;
    const mitDatei = zeilen.filter((z) => z.check === 'found');
    for (const z of zeilen.filter((z) => z.check !== 'found')) {
      protokoll.push({ system: 'SharePoint', status: 'uebersprungen', text: `${z.key}: ${z.check === 'missing-link' ? 'kein Link in Schritt 1' : z.check === 'not-found' ? 'Datei nicht gefunden' : z.check === 'unchecked' ? 'SharePoint nicht eingerichtet' : 'Datei nicht prüfbar'} – nicht kopiert`, detail: z.checkFehler });
    }

    let ziel: { driveId: string; ordnerId: string } | undefined;
    let manuellGrund: string | undefined;
    if (mitDatei.length) {
      try {
        const zo = await sp.zielordner();
        let ordnerId = zo.ordner.id;
        if (a.unterordner) {
          ordnerId = (await sp.unterordner(zo.driveId, zo.ordner.id, teKey)).id;
          protokoll.push({ system: 'SharePoint', status: 'ok', text: `Unterordner ${teKey}/ bereit` });
        }
        ziel = { driveId: zo.driveId, ordnerId };
      } catch (e) {
        manuellGrund = (e as Error).message;
      }
    }
    // Je Datei: laden, für Plan + Execution anpassen (BGM, UNB, UNZ), im Zielordner ablegen.
    for (const z of mitDatei) {
      const name = `${z.key}_${z.dateiName}`;
      const download = downloadPfad(v.key, teKey, z.key);
      let edi;
      try {
        edi = ediAnpassen(await sp.herunterladen(await sp.dateiZuLink(z.link!)), { planKey: v.key, executionKey: teKey });
      } catch (e) {
        protokoll.push({ system: 'SharePoint', status: 'fehler', text: `${z.key}: Datei konnte nicht geladen oder angepasst werden`, detail: (e as Error).message });
        continue;
      }
      const info = zusammenfassung(edi) + (edi.warnungen.length ? ' · ⚠️ ' + edi.warnungen.join(' ') : '');
      if (!ziel) {
        protokoll.push({ system: 'SharePoint', status: 'manuell', text: `${z.key}: angepasste Datei herunterladen und ablegen in ${zielPfad}/${name}`, detail: `${info} · ${manuellGrund}`, download });
        continue;
      }
      try {
        await sp.hochladen(ziel.driveId, ziel.ordnerId, name, edi.inhalt);
        protokoll.push({ system: 'SharePoint', status: edi.warnungen.length ? 'warnung' : 'ok', text: `${z.key}: Datei angepasst und abgelegt`, detail: `${zielPfad}/${name} · ${info}`, download });
      } catch (e) {
        protokoll.push({ system: 'SharePoint', status: 'manuell', text: `${z.key}: Ablegen fehlgeschlagen – angepasste Datei herunterladen und ablegen in ${zielPfad}/${name}`, detail: `${info} · ${(e as Error).message}`, download });
      }
    }
    return { executionKey: teKey, zielPfad, protokoll };
  },

  async statusWerte(s) {
    return statusWerte(brauchtXray(s));
  },

  async runStatus(s, runId, status) {
    const xray = brauchtXray(s);
    await runStatusSetzen(xray, runId, status);
    const r = await runStatusLesen(xray, runId).catch(() => undefined);
    return { status: r?.status.name ?? status, startedOn: r?.startedOn, finishedOn: r?.finishedOn };
  },

  async runKommentar(s, runId, kommentar) {
    await runKommentarSetzen(brauchtXray(s), runId, kommentar);
  },

  async kopfEintrag(s, runId, feld, wert) {
    const xray = brauchtXray(s);
    // immer frisch aus Xray lesen, damit nichts überschrieben wird, was inzwischen dort eingetragen wurde
    const alt = await runKommentarLesen(xray, runId);
    const kommentar = kopfAnfuegen(alt, feld, wert, zeitstempel(), jiraFuer(s)?.nutzer);
    await runKommentarSetzen(xray, runId, kommentar);
    return { kommentar };
  },

  async schritt(s, runId, stepId, a) {
    const xray = brauchtXray(s);
    const daten: { status?: string; comment?: string; actualResult?: string } = {};
    if (a.status !== undefined) daten.status = a.status;
    if (a.kommentar !== undefined) daten.comment = a.kommentar;
    if (a.istErgebnis !== undefined) daten.actualResult = a.istErgebnis;
    const warnungen = await schrittSetzen(xray, runId, stepId, daten);
    let r = await runStatusLesen(xray, runId).catch(() => undefined);
    // Nach einer Status-Änderung den Run-Status aus den Schritten ableiten und setzen, falls Xray ihn nicht passend berechnet hat.
    if (a.status !== undefined && r?.steps?.length) {
      const namen = (await statusWerte(xray)).run.map((w) => w.name);
      const soll = runStatusAusSchritten(r.steps.map((st) => st.status?.name), namen);
      if (soll && soll !== r.status.name) {
        await runStatusSetzen(xray, runId, soll);
        r = await runStatusLesen(xray, runId).catch(() => r);
      }
    }
    return { status: r?.status.name ?? '', startedOn: r?.startedOn, finishedOn: r?.finishedOn, warnungen };
  },

  async dateiAngepasst(s, planKey, executionKey, testKey) {
    const xray = brauchtXray(s);
    const p = await planLesen(xray, planKey);
    const t = p.tests.find((x) => x.jira.key === testKey);
    if (!t) throw new ApiFehler('Cockpit', 404, `${testKey} ist nicht in ${planKey} enthalten.`);
    const link = linkAusDaten(t.steps?.[0]?.data);
    if (!link) throw new ApiFehler('Cockpit', 404, `${testKey}: kein SharePoint-Link in Schritt 1.`);
    const item = await sp.dateiZuLink(link);
    const edi = ediAnpassen(await sp.herunterladen(item), { planKey, executionKey });
    return { name: `${testKey}_${item.name}`, inhalt: edi.inhalt };
  },
};
