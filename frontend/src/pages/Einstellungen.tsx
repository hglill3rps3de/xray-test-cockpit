import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useZugang } from '../App';
import { Brot, FehlerBox, Laden } from '../components/ui';

const quelleText = (q?: string) => (q === 'env' ? 'aus der .env-Datei' : q === 'sitzung' ? 'in dieser Sitzung hinterlegt' : '');

export default function Einstellungen() {
  const z = useZugang();
  const qc = useQueryClient();
  const neuLaden = () => qc.invalidateQueries();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');

  const jira = useMutation({ mutationFn: () => api.jiraSetzen(email, token), onSuccess: () => { setToken(''); neuLaden(); } });
  const jiraWeg = useMutation({ mutationFn: api.jiraLoeschen, onSuccess: neuLaden });
  const xray = useMutation({ mutationFn: () => api.xraySetzen(clientId, secret), onSuccess: () => { setSecret(''); neuLaden(); } });
  const xrayWeg = useMutation({ mutationFn: api.xrayLoeschen, onSuccess: neuLaden });

  if (z.isLoading) return <Laden text="Prüfe Zugang …" />;
  if (z.error || !z.data) return <FehlerBox fehler={z.error} />;
  const s = z.data;
  const bereit = s.jira.ok && s.xray.ok;

  return (
    <>
      <Brot>Einstellungen</Brot>
      <div className="karte">
        <h1>Zugänge</h1>
        <p className="leise" style={{ margin: 0 }}>
          Zugangsdaten werden nur im Backend gespeichert und nie wieder vollständig angezeigt.
          {s.mock && ' Demo-Modus: Es wird keine Verbindung aufgebaut.'}
        </p>
        {bereit && <div className="ok-box" style={{ marginTop: 14 }}>✔ Alles bereit. <Link to="/">Weiter zu den Tests</Link></div>}
      </div>

      <div className="karte">
        <h2>Jira Cloud</h2>
        <p className="leise" style={{ marginTop: 0 }}>Instanz: <span className="mono">{s.jiraBaseUrl ?? 'JIRA_BASE_URL fehlt in der .env'}</span></p>
        {s.jira.ok
          ? <p><span className="ok">✔ Angemeldet als {s.jira.nutzer}</span> <span className="leise">· {s.jira.email} · {quelleText(s.jira.quelle)}</span></p>
          : s.jira.quelle && <p className="d-not-found">✖ Zugang {quelleText(s.jira.quelle)} wird von Jira abgelehnt.</p>}
        <form className="formgrid" onSubmit={(e) => { e.preventDefault(); jira.mutate(); }}>
          <label htmlFor="email">E-Mail-Adresse</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={s.jira.email ?? 'name@rps.de'} autoComplete="username" />
          <label htmlFor="token">API-Token</label>
          <input id="token" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={s.jira.ok ? '•••••••• (hinterlegt)' : 'id.atlassian.com → Sicherheit → API-Tokens'} autoComplete="off" />
          <span />
          <div className="zeile">
            <button className="btn" disabled={!email || !token || jira.isPending}>{jira.isPending ? 'Prüfe …' : 'Prüfen & speichern'}</button>
            {s.jira.quelle === 'sitzung' && <button type="button" className="btn zweit" onClick={() => jiraWeg.mutate()}>Löschen</button>}
          </div>
        </form>
        {jira.error && <div style={{ marginTop: 12 }}><FehlerBox fehler={jira.error} /></div>}
      </div>

      <div className="karte">
        <h2>Xray Cloud</h2>
        {s.xray.ok
          ? <p><span className="ok">✔ Xray-Zugriff funktioniert</span> <span className="leise">· Client ID {s.xray.clientIdMaskiert} · Region {s.xray.region} · {quelleText(s.xray.quelle)}</span></p>
          : s.xray.quelle && <p className="d-not-found">✖ Zugang {quelleText(s.xray.quelle)} wird von Xray abgelehnt.</p>}
        <form className="formgrid" onSubmit={(e) => { e.preventDefault(); xray.mutate(); }}>
          <label htmlFor="cid">Client ID</label>
          <input id="cid" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={s.xray.clientIdMaskiert ?? 'vom Jira-Admin'} autoComplete="off" />
          <label htmlFor="cs">Client Secret</label>
          <input id="cs" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={s.xray.ok ? '•••••••• (hinterlegt)' : ''} autoComplete="off" />
          <span />
          <div className="zeile">
            <button className="btn" disabled={!clientId || !secret || xray.isPending}>{xray.isPending ? 'Prüfe …' : 'Prüfen & speichern'}</button>
            {s.xray.quelle === 'sitzung' && <button type="button" className="btn zweit" onClick={() => xrayWeg.mutate()}>Löschen</button>}
          </div>
        </form>
        {xray.error && <div style={{ marginTop: 12 }}><FehlerBox fehler={xray.error} /></div>}
      </div>

      <div className="karte">
        <h2>SharePoint</h2>
        <p style={{ marginTop: 0 }}>
          {s.graph.konfiguriert
            ? <span className="ok">✔ Eingerichtet ({s.graph.art === 'app' ? 'App-Registrierung' : 'Zugriffstoken aus der .env – läuft nach ca. 1 Stunde ab'})</span>
            : <span className="d-missing-link">⚠️ Nicht eingerichtet – Dateien werden nicht geprüft und müssen von Hand kopiert werden.</span>}
        </p>
        <p className="leise">Wird zentral im Backend über die .env konfiguriert (GRAPH_…). Zielordner: <span className="mono">{s.zielordner}</span></p>
      </div>
    </>
  );
}
