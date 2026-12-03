import type {
  AusfuehrenAuftrag, AusfuehrenErgebnis, ExecDetail, PlanDetail, RunZeile, SchrittAenderung, StatusWerte, SuchTreffer, ZugangStatus,
} from '../../backend/src/types';

export type RunStand = Pick<RunZeile, 'status' | 'startedOn' | 'finishedOn'>;

export type * from '../../backend/src/types';

export class ApiFehler extends Error {
  constructor(public status: number, message: string, public system?: string) {
    super(message);
  }
}

async function anfrage<T>(pfad: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api' + pfad, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    credentials: 'same-origin',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiFehler(res.status, body.fehler ?? `HTTP ${res.status}`, body.system);
  }
  return res.json();
}

export const api = {
  zugang: () => anfrage<ZugangStatus>('/zugang'),
  jiraSetzen: (email: string, token: string) => anfrage('/zugang/jira', { method: 'PUT', body: JSON.stringify({ email, token }) }),
  jiraLoeschen: () => anfrage('/zugang/jira', { method: 'DELETE' }),
  xraySetzen: (clientId: string, clientSecret: string) => anfrage('/zugang/xray', { method: 'PUT', body: JSON.stringify({ clientId, clientSecret }) }),
  xrayLoeschen: () => anfrage('/zugang/xray', { method: 'DELETE' }),
  suche: (q: string, nurPlaene = false) => anfrage<SuchTreffer[]>('/suche?q=' + encodeURIComponent(q) + (nurPlaene ? '&nur=plaene' : '')),
  plan: (key: string) => anfrage<PlanDetail>('/plans/' + encodeURIComponent(key)),
  execution: (key: string) => anfrage<ExecDetail>('/executions/' + encodeURIComponent(key)),
  ausfuehren: (planKey: string, a: AusfuehrenAuftrag) =>
    anfrage<AusfuehrenErgebnis>(`/plans/${encodeURIComponent(planKey)}/ausfuehrungen`, { method: 'POST', body: JSON.stringify(a) }),
  // Durchführung
  statusWerte: () => anfrage<StatusWerte>('/status-werte'),
  runStatus: (runId: string, status: string) =>
    anfrage<RunStand>(`/runs/${encodeURIComponent(runId)}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
  runKommentar: (runId: string, kommentar: string) =>
    anfrage(`/runs/${encodeURIComponent(runId)}/kommentar`, { method: 'PUT', body: JSON.stringify({ kommentar }) }),
  kopfEintrag: (runId: string, feld: string, wert: string) =>
    anfrage<{ kommentar: string }>(`/runs/${encodeURIComponent(runId)}/kopf`, { method: 'POST', body: JSON.stringify({ feld, wert }) }),
  schritt: (runId: string, stepId: string, a: SchrittAenderung) =>
    anfrage<RunStand & { warnungen: string[] }>(`/runs/${encodeURIComponent(runId)}/schritte/${encodeURIComponent(stepId)}`, { method: 'PUT', body: JSON.stringify(a) }),
};
