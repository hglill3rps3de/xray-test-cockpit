import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useZugang } from '../App';
import { Badge, Brot, Datei, DateiCheckAnzeige, datum, FehlerBox, jiraLink, Laden, statusKlasse } from '../components/ui';
import { zuletztMerken } from './Start';

const FARBE: Record<string, string> = { PASS: 'var(--pass)', FAIL: 'var(--fail)', EXECUTING: 'var(--exec)', TODO: 'var(--blau-mittel)', ANDERE: 'var(--todo)' };
const KLASSEN = ['PASS', 'FAIL', 'EXECUTING', 'TODO', 'ANDERE'] as const;

export default function Execution() {
  const { key = '' } = useParams();
  const nav = useNavigate();
  const z = useZugang();
  const [filter, setFilter] = useState('ALLE');
  const ex = useQuery({ queryKey: ['execution', key], queryFn: () => api.execution(key) });
  useEffect(() => {
    if (ex.data) zuletztMerken({ key: ex.data.key, typ: 'Test Execution', summary: ex.data.summary });
  }, [ex.data]);

  const brot = <Brot><Link to="/">Start</Link> › Test Execution {key}</Brot>;
  if (ex.isLoading) return <>{brot}<Laden text="Lade Test Runs …" /></>;
  if (ex.error || !ex.data) return <>{brot}<FehlerBox fehler={ex.error} /></>;
  const e = ex.data;
  const n = e.runs.length || 1;
  const c = Object.fromEntries(KLASSEN.map((k) => [k, e.runs.filter((r) => statusKlasse(r.status) === k).length])) as Record<string, number>;
  const dateiProbleme = e.runs.filter((r) => r.check !== 'found').length;
  const liste = e.runs.filter((r) => filter === 'ALLE' || (filter === 'DATEI' ? r.check !== 'found' : statusKlasse(r.status) === filter));

  return (
    <>
      {brot}
      <div className="karte">
        <div className="kopf">
          <div>
            <span className="badge b-TODO">Test Execution</span>
            <h1 style={{ marginTop: 8 }}>{e.key} · {e.summary}</h1>
          </div>
          <div className="zeile">
            <button className="btn zweit" onClick={() => ex.refetch()} disabled={ex.isFetching}>{ex.isFetching ? 'Aktualisiere …' : '↻ Aktualisieren'}</button>
            <a className="btn zweit" href={jiraLink(z.data?.jiraBaseUrl, e.key)} target="_blank" rel="noreferrer">In Jira öffnen ↗</a>
            <button className="btn" disabled title="Ab Phase 2">Übergeben</button>
          </div>
        </div>
        <div className="meta">
          <div><b>Status</b>{e.status}</div>
          <div><b>Fix Version</b>{e.fixVersions.join(', ') || '–'}</div>
          <div><b>Testumgebung</b>{e.umgebungen.join(', ') || '–'}</div>
        </div>
        <div className="balken">
          {KLASSEN.map((k) => <span key={k} style={{ width: `${(c[k] / n) * 100}%`, background: FARBE[k] }} />)}
        </div>
        <div className="legende">
          {KLASSEN.filter((k) => c[k] || k !== 'ANDERE').map((k) => <span key={k}><i style={{ background: FARBE[k] }} />{k} {c[k]}</span>)}
        </div>
        <div className="kacheln">
          <div className="kachel"><div className="zahl">{e.runs.length}</div>Tests gesamt</div>
          <div className="kachel gruen"><div className="zahl">{Math.round((c.PASS / n) * 100)} %</div>bestanden</div>
          <div className="kachel rot"><div className="zahl">{c.FAIL}</div>fehlgeschlagen</div>
          <div className="kachel gelb"><div className="zahl">{dateiProbleme}</div>Datei-Probleme</div>
        </div>
      </div>

      <div className="karte">
        <div className="kopf" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Test Runs</h2>
          <div className="chips">
            {[['ALLE', 'Alle'], ['PASS', 'PASS'], ['FAIL', 'FAIL'], ['EXECUTING', 'EXECUTING'], ['TODO', 'TO DO'], ['DATEI', 'Datei-Probleme']].map(([k, l]) => (
              <span key={k} className={`chip ${filter === k ? 'an' : ''}`} onClick={() => setFilter(k)}>{l}</span>
            ))}
          </div>
        </div>
        <table>
          <thead><tr><th>Test</th><th>Titel</th><th>Status</th><th>Datei (Schritt 1)</th><th>SharePoint</th><th>Schritte</th><th>Abgeschlossen</th></tr></thead>
          <tbody>
            {liste.map((r) => (
              <tr key={r.key} className="klick" onClick={() => nav(`/executions/${e.key}/tests/${r.key}`)}>
                <td className="mono"><Link to={`/executions/${e.key}/tests/${r.key}`}>{r.key}</Link></td>
                <td>{r.summary}</td>
                <td><Badge status={r.status} /></td>
                <td><Datei name={r.dateiName} url={r.dateiUrl} link={r.link} /></td>
                <td><DateiCheckAnzeige check={r.check} titel={r.checkFehler} /></td>
                <td>{r.steps.length}</td>
                <td className="leise">{datum(r.finishedOn)}</td>
              </tr>
            ))}
            {!liste.length && <tr><td colSpan={7} className="leise">Keine Tests für diesen Filter.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
