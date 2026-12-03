import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import { config } from './config.js';
import { echterDienst, keyAus } from './dienst.js';
import { ApiFehler } from './fehler.js';
import { mockDienst } from './mock.js';
import { sitzungHolen } from './sitzung.js';
import type { AusfuehrenAuftrag } from './types.js';
import { istKopfFeld } from './kopf.js';

const dienst = config.mock ? mockDienst : echterDienst;
// Logger ohne Request-Bodies: Zugangsdaten dürfen nie im Protokoll landen.
const app = Fastify({ logger: { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] } });
await app.register(cookie);

const COOKIE = 'tc_sitzung';
function sitzung(req: FastifyRequest, rep: FastifyReply) {
  const s = sitzungHolen(req.cookies[COOKIE]);
  if (req.cookies[COOKIE] !== s.id) {
    rep.setCookie(COOKIE, s.id, { httpOnly: true, sameSite: 'lax', path: '/', secure: req.protocol === 'https' });
  }
  return s;
}

const schluessel = (k: string) => {
  const key = keyAus(k);
  if (!key) throw new ApiFehler('Cockpit', 400, `Ungültiger Vorgangs-Key: ${k}`);
  return key;
};

app.setErrorHandler((err, _req, rep) => {
  if (err instanceof ApiFehler) {
    const status = err.status >= 400 && err.status < 600 ? (err.status === 401 && err.system !== 'Cockpit' ? 502 : err.status) : 502;
    return rep.status(status).send({ fehler: err.message, system: err.system });
  }
  app.log.error(err);
  const e = err as { statusCode?: number; message?: string };
  return rep.status(e.statusCode ?? 500).send({ fehler: e.message ?? 'Unbekannter Fehler', system: 'Cockpit' });
});

app.get('/api/zugang', (req, rep) => dienst.status(sitzung(req, rep)));

app.put<{ Body: { email?: string; token?: string } }>('/api/zugang/jira', async (req, rep) => {
  const { email, token } = req.body ?? {};
  if (!email?.trim() || !token?.trim()) throw new ApiFehler('Cockpit', 400, 'E-Mail und API-Token angeben.');
  await dienst.jiraSetzen(sitzung(req, rep), email.trim(), token.trim());
  return { ok: true };
});
app.delete('/api/zugang/jira', async (req, rep) => {
  delete sitzung(req, rep).jira;
  return { ok: true };
});

app.put<{ Body: { clientId?: string; clientSecret?: string } }>('/api/zugang/xray', async (req, rep) => {
  const { clientId, clientSecret } = req.body ?? {};
  if (!clientId?.trim() || !clientSecret?.trim()) throw new ApiFehler('Cockpit', 400, 'Client ID und Client Secret angeben.');
  await dienst.xraySetzen(sitzung(req, rep), clientId.trim(), clientSecret.trim());
  return { ok: true };
});
app.delete('/api/zugang/xray', async (req, rep) => {
  delete sitzung(req, rep).xray;
  return { ok: true };
});

app.get<{ Querystring: { q?: string; nur?: string } }>('/api/suche', (req, rep) => dienst.suche(sitzung(req, rep), req.query.q ?? '', req.query.nur === 'plaene'));
app.get<{ Params: { key: string } }>('/api/plans/:key', (req, rep) => dienst.plan(sitzung(req, rep), schluessel(req.params.key)));
app.get<{ Params: { key: string } }>('/api/executions/:key', (req, rep) => dienst.execution(sitzung(req, rep), schluessel(req.params.key)));
app.post<{ Params: { key: string }; Body: AusfuehrenAuftrag }>('/api/plans/:key/ausfuehrungen', async (req, rep) => {
  const b = req.body;
  if (!Array.isArray(b?.testKeys) || !b.testKeys.length) throw new ApiFehler('Cockpit', 400, 'Keine Tests ausgewählt.');
  if (!b.titel?.trim()) throw new ApiFehler('Cockpit', 400, 'Titel fehlt.');
  return dienst.ausfuehren(sitzung(req, rep), schluessel(req.params.key), {
    testKeys: b.testKeys.map(String),
    titel: b.titel.trim(),
    umgebung: b.umgebung?.trim() || undefined,
    unterordner: b.unterordner !== false,
  });
});

app.get<{ Params: { plan: string; exec: string; test: string } }>('/api/plans/:plan/executions/:exec/dateien/:test', async (req, rep) => {
  const d = await dienst.dateiAngepasst(sitzung(req, rep), schluessel(req.params.plan), schluessel(req.params.exec), schluessel(req.params.test));
  const ascii = d.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  return rep
    .header('Content-Type', 'application/octet-stream')
    .header('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(d.name)}`)
    .send(d.inhalt);
});

// ---- Durchführung: Dokumentation in den Test Run schreiben ----
app.get('/api/status-werte', (req, rep) => dienst.statusWerte(sitzung(req, rep)));

// IDs kommen aus Xray; ihr Format ist nicht dokumentiert. Nur offensichtlich Unsinniges ablehnen,
// die Werte gehen ausschließlich als GraphQL-Variablen raus.
const idPruefen = (art: string) => (id: string) => {
  if (!/^[^\s/\\?#]{1,200}$/.test(id)) throw new ApiFehler('Cockpit', 400, `Ungültige ${art}: ${id.slice(0, 80)}`);
  return id;
};
const runIdPruefen = idPruefen('Test-Run-ID');
const schrittIdPruefen = idPruefen('Schritt-ID');

app.put<{ Params: { run: string }; Body: { status?: string } }>('/api/runs/:run/status', async (req, rep) => {
  if (!req.body?.status?.trim()) throw new ApiFehler('Cockpit', 400, 'Status fehlt.');
  return dienst.runStatus(sitzung(req, rep), runIdPruefen(req.params.run), req.body.status.trim());
});

app.put<{ Params: { run: string }; Body: { kommentar?: string } }>('/api/runs/:run/kommentar', async (req, rep) => {
  await dienst.runKommentar(sitzung(req, rep), runIdPruefen(req.params.run), String(req.body?.kommentar ?? ''));
  return { ok: true };
});

app.post<{ Params: { run: string }; Body: { feld?: string; wert?: string } }>('/api/runs/:run/kopf', async (req, rep) => {
  const { feld, wert } = req.body ?? {};
  if (!feld || !istKopfFeld(feld)) throw new ApiFehler('Cockpit', 400, `Unbekanntes Feld: ${feld}`);
  if (typeof wert !== 'string' || !wert.trim()) throw new ApiFehler('Cockpit', 400, 'Leere Werte werden nicht gespeichert.');
  if (wert.length > 4000) throw new ApiFehler('Cockpit', 400, 'Text zu lang (max. 4000 Zeichen).');
  return dienst.kopfEintrag(sitzung(req, rep), runIdPruefen(req.params.run), feld, wert);
});

app.put<{ Params: { run: string; schritt: string }; Body: { status?: string; kommentar?: string; istErgebnis?: string } }>(
  '/api/runs/:run/schritte/:schritt',
  async (req, rep) => {
    const b = req.body ?? {};
    const a = {
      status: typeof b.status === 'string' && b.status.trim() ? b.status.trim() : undefined,
      kommentar: typeof b.kommentar === 'string' ? b.kommentar : undefined,
      istErgebnis: typeof b.istErgebnis === 'string' ? b.istErgebnis : undefined,
    };
    if (a.status === undefined && a.kommentar === undefined && a.istErgebnis === undefined) throw new ApiFehler('Cockpit', 400, 'Nichts zu ändern.');
    return dienst.schritt(sitzung(req, rep), runIdPruefen(req.params.run), schrittIdPruefen(req.params.schritt), a);
  },
);

await app.listen({ port: config.port, host: '127.0.0.1' });
app.log.info(config.mock ? 'Demo-Modus mit Beispieldaten (MOCK=1)' : `Jira: ${config.jiraBaseUrl ?? '(JIRA_BASE_URL fehlt)'}`);
