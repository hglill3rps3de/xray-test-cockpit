import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, type AusfuehrenErgebnis, type ProtokollStatus } from '../api';
import { useZugang } from '../App';
import { Brot, Datei, DateiCheckAnzeige, FehlerBox, jiraLink, Laden } from '../components/ui';

const ICON: Record<ProtokollStatus, string> = { ok: '✅', fehler: '❌', uebersprungen: '⏭️', manuell: '✋', warnung: '⚠️' };
const heute = () => new Date().toLocaleDateString('de-DE');

export default function Ausfuehren() {
  const { key = '' } = useParams();
  const z = useZugang();
  const qc = useQueryClient();
  const [such] = useSearchParams();
  const vorauswahl = such.get('tests')?.split(',').filter(Boolean);
  const plan = useQuery({ queryKey: ['plan', key], queryFn: () => api.plan(key) });
  const [auswahl, setAuswahl] = useState<Set<string> | null>(null);
  const [titel, setTitel] = useState('');
  const [umgebung, setUmgebung] = useState('');
  const [unterordner, setUnterordner] = useState(true);

  useEffect(() => {
    if (plan.data && auswahl === null) {
      // Vorauswahl aus der Plan-Übersicht (?tests=…), sonst alle Tests mit gültiger Datei
      setAuswahl(new Set(vorauswahl?.length ? vorauswahl : plan.data.tests.filter((t) => t.check === 'found').map((t) => t.key)));
      setTitel(`Testlauf ${plan.data.summary} – ${heute()}`);
    }
  }, [plan.data, auswahl, vorauswahl]);

  const lauf = useMutation({
    mutationFn: () => api.ausfuehren(key, { testKeys: [...auswahl!], titel, umgebung, unterordner }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['plan', key] });
      qc.invalidateQueries({ queryKey: ['suche'] });
    },
  });

  const brot = <Brot><Link to="/">Start</Link> › <Link to={`/plans/${key}`}>{key}</Link> › Testausführung erstellen</Brot>;
  if (plan.isLoading || !auswahl) return <>{brot}{plan.error ? <FehlerBox fehler={plan.error} /> : <Laden text="Lade Tests und prüfe Dateien auf SharePoint …" />}</>;
  if (plan.error || !plan.data) return <>{brot}<FehlerBox fehler={plan.error} /></>;
  if (lauf.isPending) return <>{brot}<div className="karte"><h1>Testausführung wird erstellt …</h1><Laden text="Lege Test Execution an, verknüpfe sie mit dem Plan und kopiere die Dateien. Das kann einen Moment dauern." /></div></>;
  if (lauf.data) return <>{brot}<Ergebnis e={lauf.data} planKey={key} jiraBase={z.data?.jiraBaseUrl} /></>;

  const p = plan.data;
  const umschalten = (k: string) => {
    const neu = new Set(auswahl);
    if (neu.has(k)) neu.delete(k); else neu.add(k);
    setAuswahl(neu);
  };
  const waehle = (m: 'alle' | 'ok' | 'keine') => setAuswahl(new Set(p.tests.filter((t) => m === 'alle' || (m === 'ok' && t.check === 'found')).map((t) => t.key)));
  const gewaehlt = p.tests.filter((t) => auswahl.has(t.key));
  const mitDatei = gewaehlt.filter((t) => t.check === 'found').length;
  const ohneDatei = gewaehlt.length - mitDatei;
  const beispiel = gewaehlt.find((t) => t.check === 'found');

  return (
    <>
      {brot}
      <div className="karte">
        <h1>Testausführung erstellen</h1>
        <p className="leise" style={{ margin: 0 }}>aus Test Plan <b>{p.key}</b> · {p.summary}</p>
      </div>
      {lauf.error && <FehlerBox fehler={lauf.error} />}

      <div className="karte">
        <div className="kopf" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}><span className="nr">1</span>Tests auswählen</h2>
          <div className="zeile">
            <span className="zaehler"><b>{gewaehlt.length}</b> von {p.tests.length} ausgewählt</span>
            <button className="btn zweit" onClick={() => waehle('alle')}>Alle</button>
            <button className="btn zweit" onClick={() => waehle('ok')}>Nur mit Datei</button>
            <button className="btn zweit" onClick={() => waehle('keine')}>Keine</button>
          </div>
        </div>
        <table>
          <thead><tr><th style={{ width: 36 }} /><th>Test</th><th>Titel</th><th>Datei (Schritt 1 · Daten)</th><th>SharePoint</th></tr></thead>
          <tbody>
            {p.tests.map((t) => (
              <tr key={t.key} className={`klick ${auswahl.has(t.key) ? '' : 'aus'}`} onClick={() => umschalten(t.key)}>
                <td><input type="checkbox" checked={auswahl.has(t.key)} onChange={() => umschalten(t.key)} onClick={(e) => e.stopPropagation()} /></td>
                <td className="mono">{t.key}</td>
                <td>{t.summary}</td>
                <td><Datei name={t.dateiName} url={t.dateiUrl} link={t.link} /></td>
                <td><DateiCheckAnzeige check={t.check} titel={t.checkFehler} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {ohneDatei > 0 && (
          <div className="hinweis warn" style={{ margin: '14px 0 0' }}>
            ⚠️ {ohneDatei} ausgewählte(r) Test(s) ohne gültige Datei. Sie kommen in die Testausführung, es wird aber keine Datei kopiert.
          </div>
        )}
      </div>

      <div className="karte">
        <h2><span className="nr">2</span>Testausführung</h2>
        <div className="formgrid">
          <label htmlFor="titel">Titel</label>
          <input id="titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
          <label htmlFor="umgebung">Testumgebung</label>
          <input id="umgebung" value={umgebung} onChange={(e) => setUmgebung(e.target.value)} placeholder="optional, z. B. Q01" />
          <label>Fix Version</label>
          <div>{p.fixVersions.join(', ') || <span className="leise">–</span>} <small className="leise">(aus dem Plan)</small></div>
          <label>Test Plan</label>
          <div className="leise">wird automatisch mit <b>{p.key}</b> verknüpft</div>
        </div>
      </div>

      <div className="karte">
        <h2><span className="nr">3</span>Ablage auf SharePoint</h2>
        <div className="formgrid">
          <label>Zielordner</label>
          <div><div className="vorschau mono">{z.data?.zielordner}</div><small className="leise">fest vorgegeben</small></div>
          <label />
          <label><input type="checkbox" checked={unterordner} onChange={(e) => setUnterordner(e.target.checked)} /> Unterordner je Testausführung anlegen (Name = Execution-Key)</label>
          <label>Dateiname</label>
          <div><span className="mono">&lt;Test-Key&gt;_&lt;Originalname&gt;</span>{beispiel && <><br /><small className="leise">z. B. {beispiel.key}_{beispiel.dateiName}</small></>}</div>
          <label>Anpassung der Datei</label>
          <div>
            <span className="mono">BGM</span> Belegnummer → <span className="mono">{p.key}_&lt;Execution-Key&gt;</span><br />
            <span className="mono">UNB</span> / <span className="mono">UNZ</span> Referenz → Nummer der Execution<br />
            <small className="leise">alles andere bleibt unverändert (Zeichensatz, übrige Segmente)</small>
          </div>
          <label>Wenn Datei existiert</label>
          <div>Neue Datei wird umbenannt (nichts wird überschrieben)</div>
        </div>
        {!z.data?.graph.konfiguriert && (
          <div className="hinweis warn" style={{ margin: '14px 0 0' }}>⚠️ SharePoint ist im Backend nicht eingerichtet. Die Testausführung wird angelegt, die Dateien müssen von Hand kopiert werden.</div>
        )}
      </div>

      <div className="aktionen">
        <Link className="btn zweit" to={`/plans/${p.key}`}>Abbrechen</Link>
        <button className="btn" disabled={!gewaehlt.length || !titel.trim()} onClick={() => lauf.mutate()}>
          Testausführung erstellen{mitDatei ? ` & ${mitDatei} ${mitDatei === 1 ? 'Datei' : 'Dateien'} ablegen` : ''}
        </button>
      </div>
    </>
  );
}

function Ergebnis({ e, planKey, jiraBase }: { e: AusfuehrenErgebnis; planKey: string; jiraBase?: string }) {
  const manuell = e.protokoll.filter((p) => p.status === 'manuell');
  const fehler = e.protokoll.filter((p) => p.status === 'fehler');
  return (
    <>
      <div className="karte">
        <div className="kopf">
          <div>
            <h1>Testausführung {e.executionKey} ist angelegt</h1>
            <p className="leise" style={{ margin: 0 }}>Ablage: <span className="mono">{e.zielPfad}/</span></p>
          </div>
          <div className="zeile">
            <a className="btn zweit" href={jiraLink(jiraBase, e.executionKey!)} target="_blank" rel="noreferrer">In Jira öffnen ↗</a>
            <Link className="btn zweit" to={`/plans/${planKey}`}>Zum Test Plan</Link>
            <Link className="btn" to={`/executions/${e.executionKey}`}>Zur Testausführung</Link>
          </div>
        </div>
      </div>
      {manuell.length > 0 && (
        <div className="hinweis warn">✋ {manuell.length} {manuell.length === 1 ? 'Datei konnte' : 'Dateien konnten'} nicht automatisch kopiert werden. Bitte die angepasste Datei über „⬇ herunterladen“ laden und in den angegebenen Ordner legen (siehe Protokoll).</div>
      )}
      {fehler.length > 0 && <div className="fehlerbox">❌ {fehler.length} Schritt(e) fehlgeschlagen, siehe Protokoll.</div>}
      <div className="karte">
        <h2>Protokoll</h2>
        <ul className="protokoll">
          {e.protokoll.map((p, i) => (
            <li key={i}>
              <span className="icon">{ICON[p.status]}</span>
              <span className={`p-${p.status}`} style={{ color: p.status === 'ok' ? 'inherit' : undefined }}>
                {p.text}{p.detail && <><br /><small className="leise mono" style={{ wordBreak: 'break-all' }}>{p.detail}</small></>}
                {p.download && <><br /><a href={p.download} download>⬇ angepasste Datei herunterladen</a></>}
              </span>
              <span className="leise">{p.system}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
