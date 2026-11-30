import { ApiFehler } from './fehler.js';

export interface JiraZugang {
  baseUrl: string;
  email: string;
  token: string;
}

export class Jira {
  private auth: string;
  constructor(private z: JiraZugang) {
    this.auth = 'Basic ' + Buffer.from(`${z.email}:${z.token}`).toString('base64');
  }

  private async anfrage<T>(pfad: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(this.z.baseUrl + pfad, {
      ...init,
      headers: { Authorization: this.auth, Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    if (!res.ok) {
      const text = await res.text();
      const msg =
        res.status === 401 ? 'Jira hat den Zugang abgelehnt (E-Mail oder API-Token falsch bzw. abgelaufen).'
        : res.status === 404 ? 'Vorgang nicht gefunden oder keine Berechtigung.'
        : `Jira ${pfad}: HTTP ${res.status} ${text.slice(0, 300)}`;
      throw new ApiFehler('Jira', res.status, msg);
    }
    return res.json() as Promise<T>;
  }

  ich() {
    return this.anfrage<{ accountId: string; displayName: string; emailAddress?: string }>('/rest/api/3/myself');
  }

  vorgang(key: string, felder = 'summary,issuetype,status,project,fixVersions,updated') {
    return this.anfrage<{
      id: string;
      key: string;
      fields: {
        summary: string;
        issuetype: { name: string };
        status: { name: string };
        project: { key: string };
        fixVersions?: { id: string; name: string }[];
        updated?: string;
      };
    }>(`/rest/api/3/issue/${encodeURIComponent(key)}?fields=${felder}`);
  }

  suche(jql: string, maxResults = 50) {
    return this.anfrage<{
      issues: { id: string; key: string; fields: { summary: string; issuetype: { name: string }; status: { name: string }; fixVersions?: { name: string }[]; updated?: string } }[];
    }>('/rest/api/3/search/jql', {
      method: 'POST',
      body: JSON.stringify({ jql, maxResults, fields: ['summary', 'issuetype', 'status', 'fixVersions', 'updated'] }),
    });
  }
}
