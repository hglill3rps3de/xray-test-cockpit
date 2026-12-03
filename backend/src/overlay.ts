import type { RunInfo } from './types.js';

// "Overlay" über Xray: Je Test zählt der Run aus der zuletzt angelegten Test Execution,
// die diesen Test enthält. Ältere Runs bilden den Verlauf (neueste zuerst).

export interface ExecMitRuns {
  key: string;
  /** Anlagedatum der Execution (Jira "created"), ISO */
  erstellt?: string;
  runs: { testIssueId: string; status: string; startedOn?: string; finishedOn?: string; runId?: string; kommentar?: string }[];
}

const nummer = (key: string) => Number(key.match(/-(\d+)$/)?.[1] ?? 0);

/** Executions von neu nach alt: nach Anlagedatum, bei Gleichstand/fehlendem Datum nach Key-Nummer. */
export function nachAktualitaet<T extends { key: string; erstellt?: string }>(execs: T[]): T[] {
  return [...execs].sort((a, b) => (b.erstellt ?? '').localeCompare(a.erstellt ?? '') || nummer(b.key) - nummer(a.key));
}

/** Verlauf je Test (Issue-ID → Runs, neueste zuerst). verlauf[0] ist der aktuelle Stand. */
export function verlaufJeTest(execs: ExecMitRuns[]): Map<string, RunInfo[]> {
  const ergebnis = new Map<string, RunInfo[]>();
  for (const e of nachAktualitaet(execs)) {
    for (const r of e.runs) {
      const liste = ergebnis.get(r.testIssueId) ?? [];
      liste.push({ executionKey: e.key, executionErstellt: e.erstellt, status: r.status, startedOn: r.startedOn, finishedOn: r.finishedOn, runId: r.runId, kommentar: r.kommentar });
      ergebnis.set(r.testIssueId, liste);
    }
  }
  return ergebnis;
}
