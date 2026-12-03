// Gemeinsame Typen für Backend und Frontend (das Frontend importiert sie nur als Typen).

/** Ein Run eines Tests in einer Execution (für die Plan-Übersicht / das Overlay). */
export interface RunInfo {
  executionKey: string;
  executionErstellt?: string;
  status: string;
  startedOn?: string;
  finishedOn?: string;
  /** Xray-ID des Test Runs (zum Zurückschreiben) */
  runId?: string;
  /** Kommentar des Test Runs (Kopf-Kommentar mit den Feldern aus kopf.ts) */
  kommentar?: string;
}

export type DateiCheck = 'found' | 'not-found' | 'missing-link' | 'unchecked' | 'fehler';

export interface TestZeile {
  issueId: string;
  key: string;
  summary: string;
  /** SharePoint-Link aus Schritt 1, Feld "Daten" */
  link?: string;
  check: DateiCheck;
  dateiName?: string;
  dateiUrl?: string;
  /** Fehlermeldung, wenn check = 'fehler' */
  checkFehler?: string;
  /** Nur in der Plan-Übersicht: Runs dieses Tests, neueste Execution zuerst (verlauf[0] = aktueller Stand). */
  verlauf?: RunInfo[];
}

export interface Schritt {
  /** Xray-ID des Schritts im Test Run (zum Zurückschreiben) */
  id?: string;
  action: string;
  data: string;
  result: string;
  status?: string;
  kommentar?: string;
  istErgebnis?: string;
}

/** Ein in Xray verfügbarer Status (für Test Runs bzw. Schritte). */
export interface StatusWert {
  name: string;
  farbe?: string;
  final?: boolean;
}
export interface StatusWerte {
  run: StatusWert[];
  schritt: StatusWert[];
}

/** Änderung an einem Schritt eines Test Runs (nur gesetzte Felder werden geschrieben). */
export interface SchrittAenderung {
  status?: string;
  kommentar?: string;
  istErgebnis?: string;
}

export interface ExecKurz {
  key: string;
  summary: string;
  status: string;
  updated?: string;
  erstellt?: string;
}

export interface PlanDetail {
  key: string;
  issueId: string;
  summary: string;
  projekt: string;
  fixVersions: string[];
  tests: TestZeile[];
  executions: ExecKurz[];
}

export interface RunZeile extends TestZeile {
  /** Xray-ID des Test Runs (zum Zurückschreiben) */
  runId?: string;
  status: string;
  kommentar?: string;
  startedOn?: string;
  finishedOn?: string;
  steps: Schritt[];
}

export interface ExecDetail {
  key: string;
  summary: string;
  status: string;
  fixVersions: string[];
  umgebungen: string[];
  runs: RunZeile[];
}

export interface SuchTreffer {
  key: string;
  typ: string;
  summary: string;
  status: string;
  fixVersions: string[];
  updated?: string;
}

export interface ZugangStatus {
  mock: boolean;
  jiraBaseUrl?: string;
  jira: { ok: boolean; nutzer?: string; email?: string; quelle?: 'sitzung' | 'env' };
  xray: { ok: boolean; region?: string; clientIdMaskiert?: string; quelle?: 'sitzung' | 'env' };
  graph: { konfiguriert: boolean; art?: 'token' | 'app' };
  zielordner: string;
}

export interface AusfuehrenAuftrag {
  testKeys: string[];
  titel: string;
  umgebung?: string;
  unterordner: boolean;
}

export type ProtokollStatus = 'ok' | 'fehler' | 'uebersprungen' | 'manuell' | 'warnung';

export interface ProtokollEintrag {
  system: 'Xray' | 'SharePoint';
  status: ProtokollStatus;
  text: string;
  detail?: string;
  /** Download der angepassten Datei (relativ, z. B. /api/plans/…/dateien/…) */
  download?: string;
}

export interface AusfuehrenErgebnis {
  executionKey?: string;
  zielPfad: string;
  protokoll: ProtokollEintrag[];
}
