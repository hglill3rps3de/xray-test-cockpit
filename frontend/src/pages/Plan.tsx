import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useZugang } from '../App';
import { Brot, Datei, DateiCheckAnzeige, datum, FehlerBox, jiraLink, Laden } from '../components/ui';
import { zuletztMerken } from './Start';

export default function Plan() {
  const { key = '' } = useParams();
  const nav = useNavigate();
  const z = useZugang();
  const plan = useQuery({ queryKey: ['plan', key], queryFn: () => api.plan(key) });
  useEffect(() => {
    if (plan.data) zuletztMerken({ key: plan.data.key, typ: 'Test Plan', summary: plan.data.summary });
  }, [plan.data]);

  if (plan.isLoading) return <><Brot><Link to="/">Start</Link> › Test Plan {key}</Brot><Laden text="Lade Test Plan und prüfe Dateien auf SharePoint …" /></>;
  if (plan.error || !plan.data) return <><Brot><Link to="/">Start</Link> › Test Plan {key}</Brot><FehlerBox fehler={plan.error} /></>;
  const p = plan.data;
  const ok = p.tests.filter((t) => t.check === 'found').length;

  return (
    <>
      <Brot><Link to="/">Start</Link> › Test Plan {p.key}</Brot>
      <div className="karte">
        <div className="kopf">
          <div>
            <span className="badge b-EXECUTING">Test Plan</span>
            <h1 style={{ marginTop: 8 }}>{p.key} · {p.summary}</h1>
          </div>
          <div className="zeile">
            <a className="btn zweit" href={jiraLink(z.data?.jiraBaseUrl, p.key)} target="_blank" rel="noreferrer">In Jira öffnen ↗</a>
            <Link className="btn" to={`/plans/${p.key}/ausfuehren`}>▶ Testausführung erstellen</Link>
          </div>
        </div>
        <div className="meta">
          <div><b>Fix Version</b>{p.fixVersions.join(', ') || '–'}</div>
          <div><b>Tests im Plan</b>{p.tests.length}</div>
          <div><b>Mit gültiger Datei</b>{ok} von {p.tests.length}</div>
          <div><b>Test Executions</b>{p.executions.length}</div>
        </div>
      </div>

      <div className="karte">
        <h2>Test Executions</h2>
        {p.executions.length ? (
          <table>
            <thead><tr><th>Key</th><th>Titel</th><th>Status</th><th>Geändert</th></tr></thead>
            <tbody>
              {p.executions.map((e) => (
                <tr key={e.key} className="klick" onClick={() => nav(`/executions/${e.key}`)}>
                  <td className="mono"><Link to={`/executions/${e.key}`}>{e.key}</Link></td>
                  <td>{e.summary}</td><td>{e.status}</td><td className="leise">{datum(e.updated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="leise">Noch keine Test Executions zu diesem Plan.</p>}
      </div>

      <div className="karte">
        <h2>Tests im Plan</h2>
        <table>
          <thead><tr><th>Test</th><th>Titel</th><th>Datei (Schritt 1 · Daten)</th><th>SharePoint</th></tr></thead>
          <tbody>
            {p.tests.map((t) => (
              <tr key={t.key}>
                <td className="mono"><a href={jiraLink(z.data?.jiraBaseUrl, t.key)} target="_blank" rel="noreferrer">{t.key}</a></td>
                <td>{t.summary}</td>
                <td><Datei name={t.dateiName} url={t.dateiUrl} link={t.link} /></td>
                <td><DateiCheckAnzeige check={t.check} titel={t.checkFehler} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
