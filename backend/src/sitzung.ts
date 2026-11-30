import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { Jira } from './jira.js';
import { Xray } from './xray.js';

// Zugangsdaten liegen nur hier im Backend, an die Sitzung (httpOnly-Cookie) gebunden.
// Sie werden nie protokolliert und nie an das Frontend zurückgegeben.
// MVP: nur im Speicher – nach einem Neustart des Backends muss man sich neu anmelden
// (oder die Werte stehen in der .env).

export interface Sitzung {
  id: string;
  jira?: { email: string; token: string; nutzer: string };
  xray?: { clientId: string; client: Xray };
  zuletzt: number;
}

const sitzungen = new Map<string, Sitzung>();
const MAX_ALTER = 12 * 60 * 60 * 1000;

export function sitzungHolen(id?: string): Sitzung {
  const jetzt = Date.now();
  for (const [k, s] of sitzungen) if (jetzt - s.zuletzt > MAX_ALTER) sitzungen.delete(k);
  let s = id ? sitzungen.get(id) : undefined;
  if (!s) {
    s = { id: randomUUID(), zuletzt: jetzt };
    sitzungen.set(s.id, s);
  }
  s.zuletzt = jetzt;
  return s;
}

// Zugang aus der .env (lokaler Betrieb, ein Nutzer). Wird verwendet, solange die Sitzung keinen eigenen hat.
let envXray: Xray | undefined;
let envJiraNutzer: string | undefined;

export function jiraFuer(s: Sitzung) {
  if (!config.jiraBaseUrl) return undefined;
  if (s.jira) return { client: new Jira({ baseUrl: config.jiraBaseUrl, email: s.jira.email, token: s.jira.token }), email: s.jira.email, nutzer: s.jira.nutzer, quelle: 'sitzung' as const };
  const { jiraEmail, jiraToken } = config.env;
  if (jiraEmail && jiraToken) return { client: new Jira({ baseUrl: config.jiraBaseUrl, email: jiraEmail, token: jiraToken }), email: jiraEmail, nutzer: envJiraNutzer, quelle: 'env' as const };
  return undefined;
}
export const envJiraNutzerMerken = (n: string) => (envJiraNutzer = n);

export function xrayFuer(s: Sitzung) {
  if (s.xray) return { client: s.xray.client, clientId: s.xray.clientId, quelle: 'sitzung' as const };
  const { xrayClientId, xrayClientSecret } = config.env;
  if (xrayClientId && xrayClientSecret) {
    envXray ??= new Xray({ clientId: xrayClientId, clientSecret: xrayClientSecret, basis: config.xrayBaseUrl });
    return { client: envXray, clientId: xrayClientId, quelle: 'env' as const };
  }
  return undefined;
}

export const maskiert = (v: string) => (v.length > 8 ? v.slice(0, 4) + '…' + v.slice(-4) : '••••');
