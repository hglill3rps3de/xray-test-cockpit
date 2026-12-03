import { ApiFehler } from './fehler.js';

// Xray Cloud hat regionale Endpunkte. Die Daten von rps-rewe-test liegen in der EU.
const KANDIDATEN = [
  'https://eu.xray.cloud.getxray.app/api/v2',
  'https://xray.cloud.getxray.app/api/v2',
  'https://us.xray.cloud.getxray.app/api/v2',
  'https://au.xray.cloud.getxray.app/api/v2',
];

export interface XrayZugang {
  clientId: string;
  clientSecret: string;
  /** fest vorgegebener Endpunkt; sonst wird die Region ermittelt */
  basis?: string;
}

export class Xray {
  basis?: string;
  private token?: string;
  private tokenBis = 0;

  constructor(private z: XrayZugang) {
    this.basis = z.basis;
  }

  private async anmelden(basis: string) {
    const res = await fetch(`${basis}/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: this.z.clientId, client_secret: this.z.clientSecret }),
    });
    if (!res.ok) {
      throw new ApiFehler('Xray', res.status, res.status === 401 ? 'Xray hat Client ID / Client Secret abgelehnt.' : `Xray-Anmeldung: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    }
    return (await res.json()) as string;
  }

  private async roh<T>(basis: string, token: string, query: string, variables: Record<string, unknown>) {
    const res = await fetch(`${basis}/graphql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await res.json().catch(() => ({}))) as { data?: T; errors?: unknown; error?: string };
    if (!res.ok || body.errors) {
      throw new ApiFehler('Xray', res.status, `Xray: ${body.error ?? JSON.stringify(body.errors ?? body).slice(0, 400)}`);
    }
    return body.data as T;
  }

  /** Region ermitteln (falls nicht vorgegeben) und gültiges Token bereitstellen. */
  async bereit() {
    if (this.token && Date.now() < this.tokenBis && this.basis) return;
    const liste = this.basis ? [this.basis] : KANDIDATEN;
    let letzter: unknown;
    for (const basis of liste) {
      try {
        const token = await this.anmelden(basis);
        await this.roh(basis, token, 'query { getTestPlans(limit: 1) { total } }', {});
        this.basis = basis;
        this.token = token;
        this.tokenBis = Date.now() + 20 * 60 * 60 * 1000; // Xray-Token gelten 24 h
        return;
      } catch (e) {
        letzter = e;
        if (!(e instanceof ApiFehler) || ![401, 403].includes(e.status)) throw e;
      }
    }
    throw letzter;
  }

  get region() {
    return this.basis?.match(/\/\/(\w+)\.xray/)?.[1]?.toUpperCase() ?? (this.basis ? 'global' : undefined);
  }

  async abfrage<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    await this.bereit();
    return this.roh<T>(this.basis!, this.token!, query, variables);
  }
}

// ---------------- Abfragen ----------------

type Jira<F> = F;
export interface XTest {
  issueId: string;
  jira: Jira<{ key: string; summary: string }>;
  steps?: { id: string; action: string; data: string; result: string }[];
}

export async function planLesen(x: Xray, key: string) {
  const tests: XTest[] = [];
  let kopf: { issueId: string; testExecutions: { results: { issueId: string; jira: { key: string; summary: string; status?: { name: string }; updated?: string; created?: string } }[] } } | undefined;
  for (let start = 0; ; start += 100) {
    const d = await x.abfrage<{ getTestPlans: { results: any[] } }>(
      `query($jql: String, $start: Int) {
        getTestPlans(jql: $jql, limit: 1) {
          results {
            issueId
            tests(start: $start, limit: 100) {
              total
              results { issueId jira(fields: ["key", "summary"]) steps { id action data result } }
            }
            testExecutions(limit: 100) {
              results { issueId jira(fields: ["key", "summary", "status", "updated", "created"]) }
            }
          }
        }
      }`,
      { jql: `key = ${key}`, start },
    );
    const p = d.getTestPlans.results[0];
    if (!p) throw new ApiFehler('Xray', 404, `Xray kennt ${key} nicht als Test Plan.`);
    kopf = p;
    tests.push(...p.tests.results);
    if (tests.length >= p.tests.total || p.tests.results.length === 0) break;
  }
  return { issueId: kopf!.issueId, tests, executions: kopf!.testExecutions.results };
}

/** Alle Runs der angegebenen Executions (ohne Schritte), seitenweise. */
export async function runsDerExecutions(x: Xray, execIssueIds: string[]) {
  const runs: { id: string; comment?: string; status: { name: string }; startedOn?: string; finishedOn?: string; test: { issueId: string }; testExecution: { issueId: string } }[] = [];
  if (!execIssueIds.length) return runs;
  for (let start = 0; ; start += 100) {
    const d = await x.abfrage<{ getTestRuns: { total: number; results: typeof runs } }>(
      `query($ids: [String], $start: Int) {
        getTestRuns(testExecIssueIds: $ids, start: $start, limit: 100) {
          total
          results { id comment status { name } startedOn finishedOn test { issueId } testExecution { issueId } }
        }
      }`,
      { ids: execIssueIds, start },
    );
    runs.push(...d.getTestRuns.results);
    if (runs.length >= d.getTestRuns.total || d.getTestRuns.results.length === 0) break;
  }
  return runs;
}

export interface XRun {
  id: string;
  status: { name: string };
  comment?: string;
  startedOn?: string;
  finishedOn?: string;
  test: { issueId: string; jira: { key: string; summary: string } };
  steps: { id: string; action: string; data: string; result: string; status?: { name: string }; comment?: string; actualResult?: string }[];
}

export async function executionLesen(x: Xray, key: string) {
  const runs: XRun[] = [];
  let kopf: { issueId: string; testEnvironments?: string[] } | undefined;
  for (let start = 0; ; start += 100) {
    const d = await x.abfrage<{ getTestExecutions: { results: any[] } }>(
      `query($jql: String, $start: Int) {
        getTestExecutions(jql: $jql, limit: 1) {
          results {
            issueId
            testEnvironments
            testRuns(start: $start, limit: 100) {
              total
              results {
                id
                status { name }
                comment
                startedOn
                finishedOn
                test { issueId jira(fields: ["key", "summary"]) }
                steps { id action data result status { name } comment actualResult }
              }
            }
          }
        }
      }`,
      { jql: `key = ${key}`, start },
    );
    const e = d.getTestExecutions.results[0];
    if (!e) throw new ApiFehler('Xray', 404, `Xray kennt ${key} nicht als Test Execution.`);
    kopf = e;
    runs.push(...e.testRuns.results);
    if (runs.length >= e.testRuns.total || e.testRuns.results.length === 0) break;
  }
  return { issueId: kopf!.issueId, umgebungen: kopf!.testEnvironments ?? [], runs };
}

export async function executionAnlegen(
  x: Xray,
  a: { projekt: string; titel: string; testIssueIds: string[]; umgebung?: string; fixVersionIds?: string[] },
) {
  const fields: Record<string, unknown> = { summary: a.titel, project: { key: a.projekt } };
  if (a.fixVersionIds?.length) fields.fixVersions = a.fixVersionIds.map((id) => ({ id }));
  const d = await x.abfrage<{ createTestExecution: { testExecution: { issueId: string; jira: { key: string } }; warnings?: string[] } }>(
    `mutation($testIssueIds: [String], $testEnvironments: [String], $jira: JSON!) {
      createTestExecution(testIssueIds: $testIssueIds, testEnvironments: $testEnvironments, jira: $jira) {
        testExecution { issueId jira(fields: ["key"]) }
        warnings
      }
    }`,
    { testIssueIds: a.testIssueIds, testEnvironments: a.umgebung ? [a.umgebung] : [], jira: { fields } },
  );
  return d.createTestExecution;
}

export async function mitPlanVerknuepfen(x: Xray, planIssueId: string, execIssueId: string) {
  const d = await x.abfrage<{ addTestExecutionsToTestPlan: { addedTestExecutions?: string[]; warning?: string } }>(
    `mutation($issueId: String!, $ids: [String]!) {
      addTestExecutionsToTestPlan(issueId: $issueId, testExecIssueIds: $ids) { addedTestExecutions warning }
    }`,
    { issueId: planIssueId, ids: [execIssueId] },
  );
  return d.addTestExecutionsToTestPlan;
}

// ---------------- Durchführung: Status und Dokumentation zurückschreiben ----------------

const STANDARD_STATUS = ['TO DO', 'EXECUTING', 'PASSED', 'FAILED'].map((name) => ({ name }));

/** Verfügbare Status aus Xray; bei Fehler die Standardstatus von Xray Cloud. */
export async function statusWerte(x: Xray) {
  try {
    const d = await x.abfrage<{ getStatuses: { name: string; color?: string; final?: boolean }[]; getStepStatuses: { name: string; color?: string }[] }>(
      'query { getStatuses { name color final } getStepStatuses { name color } }',
    );
    return {
      run: d.getStatuses.map((s) => ({ name: s.name, farbe: s.color, final: s.final })),
      schritt: d.getStepStatuses.map((s) => ({ name: s.name, farbe: s.color })),
    };
  } catch {
    return { run: STANDARD_STATUS, schritt: STANDARD_STATUS };
  }
}

export async function runStatusSetzen(x: Xray, runId: string, status: string) {
  await x.abfrage('mutation($id: String!, $status: String!) { updateTestRunStatus(id: $id, status: $status) }', { id: runId, status });
}

export async function runKommentarSetzen(x: Xray, runId: string, kommentar: string) {
  await x.abfrage('mutation($id: String!, $comment: String!) { updateTestRunComment(id: $id, comment: $comment) }', { id: runId, comment: kommentar });
}

export async function schrittSetzen(x: Xray, runId: string, stepId: string, u: { status?: string; comment?: string; actualResult?: string }) {
  const d = await x.abfrage<{ updateTestRunStep: { warnings?: string[] } }>(
    `mutation($runId: String!, $stepId: String!, $data: UpdateTestRunStepInput!) {
      updateTestRunStep(testRunId: $runId, stepId: $stepId, updateData: $data) { warnings }
    }`,
    { runId, stepId, data: u },
  );
  return d.updateTestRunStep.warnings ?? [];
}

/** Kommentar eines Test Runs frisch aus Xray lesen. */
export async function runKommentarLesen(x: Xray, runId: string) {
  const d = await x.abfrage<{ getTestRunById: { comment?: string } }>('query($id: String!) { getTestRunById(id: $id) { comment } }', { id: runId });
  return d.getTestRunById?.comment ?? '';
}

/** Aktuellen Status eines Test Runs lesen (Xray leitet ihn ggf. aus den Schritten ab). */
export async function runStatusLesen(x: Xray, runId: string) {
  const d = await x.abfrage<{ getTestRunById: { status: { name: string }; startedOn?: string; finishedOn?: string; steps?: { status?: { name: string } }[] } }>(
    'query($id: String!) { getTestRunById(id: $id) { status { name } startedOn finishedOn steps { status { name } } } }',
    { id: runId },
  );
  return d.getTestRunById;
}

/** Ersten SharePoint-Link aus einem Text holen (reiner Text, Markdown [x](url) oder Jira-Wiki [x|url]). */
export function linkAusDaten(data?: string) {
  return (data ?? '').match(/https:\/\/[^\s|\]\)"'<>]*sharepoint\.com[^\s|\]\)"'<>]*/i)?.[0];
}
