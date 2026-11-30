import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// .env aus dem Projektwurzelverzeichnis laden (falls vorhanden).
const wurzel = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
try {
  process.loadEnvFile(resolve(wurzel, '.env'));
} catch {
  /* keine .env – dann nur Umgebungsvariablen bzw. Demo-Modus */
}

const leer = (v?: string) => (v && !/[<>]/.test(v) ? v.trim() : undefined);

export const config = {
  port: Number(process.env.PORT ?? 3001),
  mock: process.env.MOCK === '1',
  jiraBaseUrl: leer(process.env.JIRA_BASE_URL)?.replace(/\/$/, ''),
  // Zugang aus der .env als Vorgabe (lokaler Betrieb). In den Einstellungen überschreibbar.
  env: {
    jiraEmail: leer(process.env.JIRA_EMAIL),
    jiraToken: leer(process.env.JIRA_API_TOKEN),
    xrayClientId: leer(process.env.XRAY_CLIENT_ID),
    xrayClientSecret: leer(process.env.XRAY_CLIENT_SECRET),
  },
  xrayBaseUrl: leer(process.env.XRAY_BASE_URL)?.replace(/\/$/, ''),
  graph: {
    accessToken: leer(process.env.GRAPH_ACCESS_TOKEN),
    tenantId: leer(process.env.GRAPH_TENANT_ID),
    clientId: leer(process.env.GRAPH_CLIENT_ID),
    clientSecret: leer(process.env.GRAPH_CLIENT_SECRET),
  },
  sharepoint: {
    host: leer(process.env.SP_HOST) ?? 'realcorevv.sharepoint.com',
    sitePath: leer(process.env.SP_SITE_PATH) ?? '/sites/rps-Projektarchiv',
    zielOrdner: leer(process.env.SP_ZIEL_ORDNER) ?? 'rpsProjektarchiv/Testcockpit Rewe/Automatrischeer Import',
  },
};

export const zielordnerAnzeige = () =>
  `https://${config.sharepoint.host}${config.sharepoint.sitePath}/…/${config.sharepoint.zielOrdner}`;
