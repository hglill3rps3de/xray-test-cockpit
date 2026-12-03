import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type PlanDetail, type TestZeile } from '../api';
import { useZugang } from '../App';
import { Badge, Brot, Datei, DateiCheckAnzeige, datum, FehlerBox, jiraLink, Laden, statusKlasse } from '../components/ui';
import { KOPF_ALLE, kopfFeldSpeichern, kopfLesen, vonText, ZellenFeld } from '../components/kopf';
import { zuletztMerken } from './Start';

// Overlay über Xray: eine Zeile je Test des Plans mit dem Stand aus der zuletzt
// angelegten Test Execution, die den Test enthält. Ältere Läufe als Verlauf.

const FARBE: Record<string, string> = { PASS: 'var(--pass)', FAIL: 'var(--fail)', EXECUTING: 'var(--exec)', TODO: 'var(--blau-mittel)', ANDERE: 'var(--todo)', NIE: 'var(--linie)' };
const KLASSEN = ['PASS', 'FAIL', 'EXECUTING', 'TODO', 'NIE'] as const;
const LABEL: Record<string, string> = { PASS: 'PASS', FAIL: 'FAIL', EXECUTING: 'EXECUTING', TODO: 'TO DO', NIE: 'nie ausgeführt' };

/** Aktueller Stand eines Tests als Farbklasse; "NIE" = in keiner Execution enthalten. */
const ZELLEN_KLASSE: Record<string, string> = { exec: 'mono', ausgefuehrt: 'leise nowrap' };

const klasse = (t: TestZeile) => (t.verlauf?.length ? statusKlasse(t.verlauf[0].status) : 'NIE');

// ---- Spalten: ein-/ausblenden und sortieren, je Browser gespeichert ----
type SpaltenEinstellung = { id: string; an: boolean }[];
const SPEICHER = 'tc.planSpalten.v1';
const STANDARD_SPALTEN: { id: string; label: string; an: boolean }[] = [
  { id: 'titel', label: 'Titel', an: true },
  { id: 'status', label: 'Aktueller Status', an: true },
  { id: 'exec', label: 'Aus Execution', an: true },
  { id: 'ausgefuehrt', label: 'Ausgeführt', an: true },
  { id: 'verlauf', label: 'Verlauf', an: true },
  { id: 'datei', label: 'Datei (Schritt 1)', an: true },
  { id: 'sharepoint', label: 'SharePoint', an: true },
  ...KOPF_ALLE.map((f) => ({ id: 'kopf:' + f.id, label: f.label, an: ['kommentar', 'idoc', 'osis', 'datum', 'belegStatus'].includes(f.id) })),
  { id: 'durchfuehren', label: 'Durchführen', an: true },
];
const LABEL_SPALTE = new Map(STANDARD_SPALTEN.map((x) => [x.id, x.label]));

function spaltenLaden(): SpaltenEinstellung {
  let gespeichert: SpaltenEinstellung = [];
  try { gespeichert = JSON.parse(localStorage.getItem(SPEICHER) ?? '[]'); } catch { /* egal */ }
  const bekannt = gespeichert.filter((x) => LABEL_SPALTE.has(x.id));
  // neue Spalten (z. B. nach einem Update) hinten anhängen
  const neu = STANDARD_SPALTEN.filter((x) => !bekannt.some((b) => b.id === x.id)).map(({ id, an }) => ({ id, an }));
  return [...bekannt, ...neu];
}

function SpaltenWahl({ spalten, setSpalten }: { spalten: SpaltenEinstellung; setSpalten: (s: SpaltenEinstellung) => void }) {
  const [offen, setOffen] = useState(false);
  const schieben = (i: number, d: number) => {
    const neu = [...spalten];
    [neu[i], neu[i + d]] = [neu[i + d], neu[i]];
    setSpalten(neu);
  };
  return (
    <div className="spaltenwahl">
      <button className="btn zweit klein" onClick={() => setOffen(!offen)}>☰ Spalten ({spalten.filter((x) => x.an).length})</button>
      {offen && (
        <div className="spalten-panel" onMouseLeave={() => setOffen(false)}>
          <div className="leise" style={{ fontSize: 12, marginBottom: 6 }}>Anzeigen und Reihenfolge – wird in diesem Browser gemerkt.</div>
          {spalten.map((sp, i) => (
            <div key={sp.id} className="spalten-zeile">
              <label><input type="checkbox" checked={sp.an} onChange={() => setSpalten(spalten.map((x) => (x.id === sp.id ? { ...x, an: !x.an } : x)))} /> {LABEL_SPALTE.get(sp.id)}{sp.id.startsWith('kopf:') && <small className="leise"> · in Xray</small>}</label>
              <span>
                <button disabled={i === 0} onClick={() => schieben(i, -1)} title="nach links">↑</button>
                <button disabled={i === spalten.length - 1} onClick={() => schieben(i, 1)} title="nach rechts">↓</button>
              </span>
            </div>
          ))}
          <button className="btn zweit klein" style={{ marginTop: 8 }} onClick={() => setSpalten(STANDARD_SPALTEN.map(({ id, an }) => ({ id, an })))}>Standard wiederherstellen</button>
        </div>
      )}
    </div>
  );
}

export default function Plan() {
  const { key = '' } = useParams();
  const nav = useNavigate();
  const z = useZugang();
  const plan = useQuery({ queryKey: ['plan', key], queryFn: () => api.plan(key) });
  const [filter, setFilter] = useState('ALLE');
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const qc = useQueryClient();
  const [spalten, setSpaltenRoh] = useState<SpaltenEinstellung>(spaltenLaden);
  const setSpalten = (s: SpaltenEinstellung) => {
    setSpaltenRoh(s);
    try { localStorage.setItem(SPEICHER, JSON.stringify(s)); } catch { /* egal */ }
  };
  useEffect(() => {
    if (plan.data) zuletztMerken({ key: plan.data.key, typ: 'Test Plan', summary: plan.data.summary });
  }, [plan.data]);

  // Durchführungsseite liest beim nächsten Öffnen neu
  useEffect(() => () => { qc.invalidateQueries({ queryKey: ['execution'], refetchType: 'none' }); }, [qc]);
  const tests = plan.data?.tests ?? [];
  const zaehler = useMemo(() => {
    const c: Record<string, number> = { PASS: 0, FAIL: 0, EXECUTING: 0, TODO: 0, ANDERE: 0, NIE: 0 };
    for (const t of tests) c[klasse(t)]++;
    return c;
  }, [tests]);

  const brot = <Brot><Link to="/">Start</Link> › Test Plan {key}</Brot>;
  if (plan.isLoading) return <>{brot}<Laden text="Lade Test Plan, alle Test Executions und prüfe Dateien auf SharePoint …" /></>;
  if (plan.error || !plan.data) return <>{brot}<FehlerBox fehler={plan.error} /></>;
  const p = plan.data;
  const n = tests.length || 1;

  const passt = (t: TestZeile) =>
    filter === 'ALLE' || (filter === 'DATEI' ? t.check !== 'found' : filter === 'OFFEN' ? klasse(t) !== 'PASS' : klasse(t) === filter);
  const liste = tests.filter(passt);
  const umschalten = (k: string) => {
    const neu = new Set(auswahl);
    if (neu.has(k)) neu.delete(k); else neu.add(k);
    setAuswahl(neu);
  };
  const alleSichtbarenGewaehlt = liste.length > 0 && liste.every((t) => auswahl.has(t.key));
  const sichtbareUmschalten = () => {
    const neu = new Set(auswahl);
    for (const t of liste) if (alleSichtbarenGewaehlt) neu.delete(t.key); else neu.add(t.key);
    setAuswahl(neu);
  };
  const waehle = (pruef: (t: TestZeile) => boolean) => setAuswahl(new Set(tests.filter(pruef).map((t) => t.key)));
  const sichtbar = spalten.filter((x) => x.an);

  /** Kopf-Kommentar des aktuellen Runs im Plan-Cache aktualisieren. */
  const kommentarImCache = (testKey: string, text: string) =>
    qc.setQueryData<PlanDetail>(['plan', key], (alt) => alt && {
      ...alt,
      tests: alt.tests.map((x) => (x.key !== testKey || !x.verlauf?.length ? x : { ...x, verlauf: [{ ...x.verlauf[0], kommentar: text }, ...x.verlauf.slice(1)] })),
    });

  const zelle = (id: string, t: TestZeile): ReactNode => {
    const a = t.verlauf?.[0];
    if (id.startsWith('kopf:')) {
      const f = KOPF_ALLE.find((x) => 'kopf:' + x.id === id)!;
      if (!a?.runId) return <span className="leise">–</span>;
      const k = kopfLesen(a.kommentar);
      const von = vonText(k.von[f.id]);
      const anzahl = k.eintraege.filter((e) => e.feld === f.id).length;
      return (
        <>
          <ZellenFeld wert={k.aktuell[f.id] ?? ''} datum={f.datum} mehrzeilig={f.id === 'kommentar'}
            titel={`${f.label}${von ? ` – zuletzt ${von}` : ''}${anzahl > 1 ? ` (${anzahl} Einträge)` : ''}. Neuer Wert wird mit Datum/Uhrzeit im Test Run in ${a.executionKey} ergänzt.`}
            onSpeichern={(v) => kopfFeldSpeichern(a.runId!, f.id, v, (text) => kommentarImCache(t.key, text))} />
          {f.id === 'kommentar' && von && <small className="leise zellen-von">{von}{anzahl > 1 && ` · ${anzahl} Einträge`}</small>}
        </>
      );
    }
    switch (id) {
      case 'titel': return t.summary;
      case 'status': return a ? <Badge status={a.status} /> : <span className="leise">nie ausgeführt</span>;
      case 'exec': return a ? <Link to={`/executions/${a.executionKey}/tests/${t.key}`} onClick={(e) => e.stopPropagation()}>{a.executionKey}</Link> : <span className="leise">–</span>;
      case 'ausgefuehrt': return datum(a?.finishedOn ?? a?.startedOn);
      case 'verlauf': return (
        <span className="verlauf">
          {(t.verlauf ?? []).slice(0, 8).map((r, i) => (
            <i key={r.executionKey} className={i === 0 ? 'aktuell' : ''} style={{ background: FARBE[statusKlasse(r.status)] }} title={`${r.executionKey}: ${r.status}`} />
          ))}
          {(t.verlauf?.length ?? 0) > 8 && <small className="leise">+{t.verlauf!.length - 8}</small>}
        </span>
      );
      case 'datei': return <Datei name={t.dateiName} url={t.dateiUrl} link={t.link} />;
      case 'sharepoint': return <DateiCheckAnzeige check={t.check} titel={t.checkFehler} />;
      case 'durchfuehren': return a && <Link className="btn klein" to={`/executions/${a.executionKey}/tests/${t.key}`} onClick={(e) => e.stopPropagation()} title={`In ${a.executionKey} durchführen und dokumentieren`}>▶ Durchführen</Link>;
    }
  };

  const erstellen = () => nav(`/plans/${p.key}/ausfuehren?tests=${[...auswahl].join(',')}`);

  return (
    <>
      {brot}
      <div className="karte">
        <div className="kopf">
          <div>
            <span className="badge b-EXECUTING">Test Plan</span>
            <h1 style={{ marginTop: 8 }}>{p.key} · {p.summary}</h1>
          </div>
          <div className="zeile">
            <button className="btn zweit" onClick={() => plan.refetch()} disabled={plan.isFetching}>{plan.isFetching ? 'Aktualisiere …' : '↻ Aktualisieren'}</button>
            <a className="btn zweit" href={jiraLink(z.data?.jiraBaseUrl, p.key)} target="_blank" rel="noreferrer">In Jira öffnen ↗</a>
          </div>
        </div>
        <div className="meta">
          <div><b>Fix Version</b>{p.fixVersions.join(', ') || '–'}</div>
          <div><b>Tests im Plan</b>{tests.length}</div>
          <div><b>Test Executions</b>{p.executions.length}</div>
          <div><b>Neueste Execution</b>{p.executions[0] ? <Link to={`/executions/${p.executions[0].key}`}>{p.executions[0].key}</Link> : '–'}</div>
        </div>
        <div className="balken">
          {KLASSEN.map((k) => <span key={k} style={{ width: `${(zaehler[k] / n) * 100}%`, background: FARBE[k] }} />)}
        </div>
        <div className="legende">
          {KLASSEN.map((k) => <span key={k}><i style={{ background: FARBE[k] }} />{LABEL[k]} {zaehler[k]}</span>)}
        </div>
        <div className="kacheln">
          <div className="kachel gruen"><div className="zahl">{Math.round((zaehler.PASS / n) * 100)} %</div>aktuell bestanden</div>
          <div className="kachel rot"><div className="zahl">{zaehler.FAIL}</div>aktuell fehlgeschlagen</div>
          <div className="kachel"><div className="zahl">{zaehler.TODO + zaehler.EXECUTING}</div>offen / in Arbeit</div>
          <div className="kachel gelb"><div className="zahl">{tests.filter((t) => t.check !== 'found').length}</div>Datei-Probleme</div>
        </div>
      </div>

      <div className="karte">
        <div className="kopf" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Tests · aktueller Stand</h2>
          <div className="chips">
            {[['ALLE', 'Alle'], ['OFFEN', 'Nicht bestanden'], ['FAIL', 'FAIL'], ['TODO', 'TO DO'], ['EXECUTING', 'EXECUTING'], ['PASS', 'PASS'], ['NIE', 'Nie ausgeführt'], ['DATEI', 'Datei-Probleme']].map(([k, l]) => (
              <span key={k} className={`chip ${filter === k ? 'an' : ''}`} onClick={() => setFilter(k)}>{l}</span>
            ))}
          </div>
        </div>
        <div className="kopf" style={{ marginBottom: 12, alignItems: 'center' }}>
          <p className="leise" style={{ margin: 0, fontSize: 13, flex: 1 }}>
            Je Test der Stand aus der zuletzt angelegten Test Execution, die ihn enthält. Die Punkte zeigen die früheren Läufe (neueste links).
            Blaue Felder kannst du direkt ausfüllen: Ein neuer Wert wird mit Datum und Uhrzeit im Kommentar des Test Runs in Xray ergänzt, alte Werte bleiben erhalten. Angezeigt wird jeweils der neueste.
          </p>
          <SpaltenWahl spalten={spalten} setSpalten={setSpalten} />
        </div>
        <div className="tabelle-scroll">
        <table>
          <thead>
            <tr>
              <th style={{ width: 36 }}><input type="checkbox" checked={alleSichtbarenGewaehlt} onChange={sichtbareUmschalten} title="Alle sichtbaren auswählen" /></th>
              <th>Test</th>
              {sichtbar.map((sp) => <th key={sp.id} className={sp.id.startsWith('kopf:') ? 'kopfspalte' : ''}>{sp.id === 'durchfuehren' ? '' : LABEL_SPALTE.get(sp.id)}</th>)}
            </tr>
          </thead>
          <tbody>
            {liste.map((t) => (
              <tr key={t.key} className={`klick ${auswahl.size && !auswahl.has(t.key) ? 'aus' : ''}`} onClick={() => umschalten(t.key)}>
                <td><input type="checkbox" checked={auswahl.has(t.key)} onChange={() => umschalten(t.key)} onClick={(e) => e.stopPropagation()} /></td>
                <td className="mono"><a href={jiraLink(z.data?.jiraBaseUrl, t.key)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{t.key}</a></td>
                {sichtbar.map((sp) => <td key={sp.id} className={ZELLEN_KLASSE[sp.id] ?? ''}>{zelle(sp.id, t)}</td>)}
              </tr>
            ))}
            {!liste.length && <tr><td colSpan={sichtbar.length + 2} className="leise">Keine Tests für diesen Filter.</td></tr>}
          </tbody>
        </table>
        </div>
      </div>

      <div className="auswahlleiste">
        <span className="zaehler"><b>{auswahl.size}</b> von {tests.length} ausgewählt</span>
        <button className="btn zweit" onClick={() => waehle((t) => klasse(t) !== 'PASS')}>Alle nicht bestandenen</button>
        <button className="btn zweit" onClick={() => waehle((t) => klasse(t) === 'FAIL')}>Nur FAIL</button>
        <button className="btn zweit" onClick={() => waehle(() => true)}>Alle</button>
        {auswahl.size > 0 && <button className="btn zweit" onClick={() => setAuswahl(new Set())}>Auswahl leeren</button>}
        <button className="btn" disabled={!auswahl.size} onClick={erstellen}>▶ Testausführung mit {auswahl.size} {auswahl.size === 1 ? 'Test' : 'Tests'} erstellen</button>
      </div>

      <div className="karte">
        <h2>Test Executions <small className="leise" style={{ fontWeight: 400 }}>(neueste zuerst)</small></h2>
        {p.executions.length ? (
          <table>
            <thead><tr><th>Key</th><th>Titel</th><th>Status</th><th>Angelegt</th><th>Geändert</th></tr></thead>
            <tbody>
              {p.executions.map((e) => (
                <tr key={e.key} className="klick" onClick={() => nav(`/executions/${e.key}`)}>
                  <td className="mono"><Link to={`/executions/${e.key}`}>{e.key}</Link></td>
                  <td>{e.summary}</td><td>{e.status}</td><td className="leise">{datum(e.erstellt)}</td><td className="leise">{datum(e.updated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="leise">Noch keine Test Executions zu diesem Plan.</p>}
      </div>
    </>
  );
}
