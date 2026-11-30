import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useZugang } from '../App';
import { Badge, Brot, Datei, DateiCheckAnzeige, datum, FehlerBox, jiraLink, Laden } from '../components/ui';

export default function TestDetail() {
  const { key = '', testKey = '' } = useParams();
  const z = useZugang();
  // Nutzt dieselben Daten wie die Execution-Übersicht (bereits im Cache, wenn man von dort kommt).
  const ex = useQuery({ queryKey: ['execution', key], queryFn: () => api.execution(key) });
  const brot = <Brot><Link to="/">Start</Link> › <Link to={`/executions/${key}`}>{key}</Link> › {testKey}</Brot>;
  if (ex.isLoading) return <>{brot}<Laden /></>;
  if (ex.error || !ex.data) return <>{brot}<FehlerBox fehler={ex.error} /></>;
  const r = ex.data.runs.find((x) => x.key === testKey);
  if (!r) return <>{brot}<FehlerBox fehler={new Error(`${testKey} ist nicht in ${key} enthalten.`)} /></>;

  return (
    <>
      {brot}
      <div className="karte">
        <div className="kopf">
          <div>
            <span className="badge b-TODO">Test</span> <Badge status={r.status} />
            <h1 style={{ marginTop: 8 }}>{r.key} · {r.summary}</h1>
          </div>
          <a className="btn zweit" href={jiraLink(z.data?.jiraBaseUrl, r.key)} target="_blank" rel="noreferrer">In Jira öffnen ↗</a>
        </div>
        <div className="meta">
          <div><b>Test Execution</b><Link to={`/executions/${key}`}>{key}</Link></div>
          <div><b>Abgeschlossen</b>{datum(r.finishedOn)}</div>
          <div><b>Datei (Schritt 1 · Daten)</b><Datei name={r.dateiName} url={r.dateiUrl} link={r.link} /></div>
          <div><b>SharePoint-Prüfung</b><DateiCheckAnzeige check={r.check} titel={r.checkFehler} /></div>
        </div>
      </div>
      {r.check === 'missing-link' && <div className="hinweis warn">⚠️ Im Feld „Daten“ von Schritt 1 steht kein SharePoint-Link. Bitte den Test in Xray ergänzen.</div>}
      {r.check === 'not-found' && <div className="hinweis warn">❌ Unter dem Link in Schritt 1 wurde auf SharePoint keine Datei gefunden.</div>}
      {r.check === 'fehler' && <div className="hinweis warn">❗ Datei konnte nicht geprüft werden: {r.checkFehler}</div>}

      <div className="karte">
        <h2>Testschritte</h2>
        <table>
          <thead><tr><th>#</th><th>Action</th><th>Data</th><th>Expected Result</th><th>Status</th></tr></thead>
          <tbody>
            {r.steps.map((s, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td style={{ whiteSpace: 'pre-wrap' }}>{s.action}</td>
                <td className="mono" style={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{s.data || <span className="leise">–</span>}</td>
                <td style={{ whiteSpace: 'pre-wrap' }}>{s.result}</td>
                <td>{s.status ? <Badge status={s.status} /> : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hinweis">ℹ️ Phase 2/3: Hier erscheinen später die Dateivorschau mit Referenznummer, der Übergabe-Verlauf sowie IDoc und Abrechnungsbeleg aus SAP.</div>
    </>
  );
}
