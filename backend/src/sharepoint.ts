import { config } from './config.js';
import { ApiFehler } from './fehler.js';

// Zugriff auf SharePoint über Microsoft Graph.
// Entweder ein Zugriffstoken aus der .env (GRAPH_ACCESS_TOKEN, z. B. aus dem Graph Explorer)
// oder eine App-Registrierung (Client Credentials, empfohlen: Sites.Selected).

const GRAPH = 'https://graph.microsoft.com/v1.0';
let appToken: { wert: string; bis: number } | undefined;

export const graphKonfiguriert = () =>
  !!(config.graph.accessToken || (config.graph.tenantId && config.graph.clientId && config.graph.clientSecret));
export const graphArt = () => (config.graph.accessToken ? 'token' : graphKonfiguriert() ? 'app' : undefined);

async function token() {
  if (config.graph.accessToken) return config.graph.accessToken;
  if (!graphKonfiguriert()) throw new ApiFehler('SharePoint', 0, 'SharePoint-Zugang ist nicht eingerichtet (GRAPH_… in der .env).');
  if (appToken && Date.now() < appToken.bis) return appToken.wert;
  const res = await fetch(`https://login.microsoftonline.com/${config.graph.tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.graph.clientId!,
      client_secret: config.graph.clientSecret!,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new ApiFehler('SharePoint', res.status, `Graph-Anmeldung: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  appToken = { wert: j.access_token, bis: Date.now() + (j.expires_in - 120) * 1000 };
  return appToken.wert;
}

async function graph(pfad: string, init: RequestInit = {}) {
  return fetch(pfad.startsWith('http') ? pfad : GRAPH + pfad, {
    ...init,
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

async function graphJson<T>(pfad: string, init?: RequestInit): Promise<T> {
  const res = await graph(pfad, init);
  if (!res.ok) {
    const text = await res.text();
    const msg =
      res.status === 401 ? 'SharePoint: Zugriffstoken ungültig oder abgelaufen (GRAPH_ACCESS_TOKEN erneuern).'
      : res.status === 403 ? 'SharePoint: Zugriff verweigert (fehlende Berechtigung).'
      : `SharePoint ${pfad}: HTTP ${res.status} ${text.slice(0, 300)}`;
    throw new ApiFehler('SharePoint', res.status, msg);
  }
  return res.json() as Promise<T>;
}

export interface DriveItem {
  id: string;
  name: string;
  webUrl: string;
  file?: object;
  folder?: object;
  parentReference: { driveId: string };
}

// Freigabelink → driveItem (https://learn.microsoft.com/graph/api/shares-get)
const shareId = (url: string) => 'u!' + Buffer.from(url).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
const encPfad = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');

const cache = new Map<string, { bis: number; wert: Promise<DriveItem> }>();
/** Datei hinter einem SharePoint-Link auflösen (60 s zwischengespeichert). */
export function dateiZuLink(link: string): Promise<DriveItem> {
  const c = cache.get(link);
  if (c && Date.now() < c.bis) return c.wert;
  const wert = graphJson<DriveItem>(`/shares/${shareId(link)}/driveItem`);
  cache.set(link, { bis: Date.now() + 60_000, wert });
  wert.catch(() => cache.delete(link));
  return wert;
}

let ziel: { driveId: string; ordner: DriveItem } | undefined;
/** Festen Zielordner auflösen (Site + Pfad aus der Konfiguration). */
export async function zielordner() {
  if (ziel) return ziel;
  const { host, sitePath, zielOrdner } = config.sharepoint;
  const site = await graphJson<{ id: string }>(`/sites/${host}:${sitePath}`);
  const drive = await graphJson<{ id: string }>(`/sites/${site.id}/drive`);
  const ordner = await graphJson<DriveItem>(`/drives/${drive.id}/root:/${encPfad(zielOrdner)}`);
  if (!ordner.folder) throw new ApiFehler('SharePoint', 400, `Zielpfad ist kein Ordner: ${zielOrdner}`);
  ziel = { driveId: drive.id, ordner };
  return ziel;
}

/** Unterordner anlegen; ein vorhandener wird weiterverwendet. */
export async function unterordner(driveId: string, parentId: string, name: string) {
  const res = await graph(`/drives/${driveId}/items/${parentId}/children`, {
    method: 'POST',
    body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
  });
  if (res.ok) return (await res.json()) as DriveItem;
  if (res.status === 409) return graphJson<DriveItem>(`/drives/${driveId}/items/${parentId}:/${encodeURIComponent(name)}`);
  throw new ApiFehler('SharePoint', res.status, res.status === 403 ? 'Keine Schreibberechtigung auf den Zielordner.' : `Unterordner anlegen: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
}

/** Inhalt einer Datei laden (Graph leitet auf eine vorab signierte Download-URL um). */
export async function herunterladen(item: DriveItem): Promise<Buffer> {
  const res = await graph(`/drives/${item.parentReference.driveId}/items/${item.id}/content`);
  if (!res.ok) throw new ApiFehler('SharePoint', res.status, `Datei laden: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Datei in einen Ordner hochladen (bis 250 MB). Bei vorhandener Datei wird umbenannt. */
export async function hochladen(driveId: string, ordnerId: string, name: string, inhalt: Buffer) {
  const res = await graph(`/drives/${driveId}/items/${ordnerId}:/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=rename`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array(inhalt),
  });
  if (!res.ok) {
    throw new ApiFehler('SharePoint', res.status, res.status === 403 ? 'Keine Schreibberechtigung auf den Zielordner.' : `Hochladen: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
  return (await res.json()) as DriveItem;
}

/** Datei kopieren. Graph kopiert asynchron (202 + Monitor-URL). Bei vorhandener Datei wird umbenannt. */
export async function kopieren(quelle: DriveItem, zielDriveId: string, zielOrdnerId: string, name: string) {
  const res = await graph(`/drives/${quelle.parentReference.driveId}/items/${quelle.id}/copy?@microsoft.graph.conflictBehavior=rename`, {
    method: 'POST',
    body: JSON.stringify({ parentReference: { driveId: zielDriveId, id: zielOrdnerId }, name }),
  });
  if (res.status !== 202) {
    throw new ApiFehler('SharePoint', res.status, res.status === 403 ? 'Keine Schreibberechtigung auf den Zielordner.' : `Kopieren: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
  const monitor = res.headers.get('location');
  let status = 'inProgress';
  for (let i = 0; i < 30 && monitor && !['completed', 'failed'].includes(status); i++) {
    await new Promise((r) => setTimeout(r, 1000));
    status = ((await (await fetch(monitor)).json()) as { status: string }).status; // Monitor-URL ohne Anmeldung
  }
  if (status === 'failed') throw new ApiFehler('SharePoint', 500, 'Kopieren fehlgeschlagen.');
  return status === 'completed' ? 'fertig' : 'laeuft';
}
