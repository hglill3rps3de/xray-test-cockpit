import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type ExecDetail, type RunZeile, type Schritt, type StatusWert } from '../api';
import { useZugang } from '../App';
import { runStatusAusSchritten } from '../../../backend/src/status';
import { KOPF_FELDER, kopfFeldSpeichern, kopfLesen, LABEL_KOPF, vonText } from '../components/kopf';
import { Badge, Brot, Datei, DateiCheckAnzeige, datum, FehlerBox, jiraLink, Laden, statusKlasse } from '../components/ui';

// Durchführung eines Tests: Schritte abarbeiten, Status, Ist-Ergebnis und Kommentare
// direkt in den Test Run dieser Execution in Xray schreiben.

type Speichern = 'ruhe' | 'laeuft' | 'ok' | 'fehler';

function SpeicherHinweis({ zustand, fehler }: { zustand: Speichern; fehler?: string }) {
  if (zustand === 'laeuft') return <span className="speicher leise"><span className="spin" /> speichert …</span>;
  if (zustand === 'ok') return <span className="speicher ok">✓ in Xray gespeichert</span>;
  if (zustand === 'fehler') return <span className="speicher d-not-found" title={fehler}>✖ nicht gespeichert{fehler ? `: ${fehler}` : ''}</span>;
  return null;
}

/** Status-Knöpfe (PASSED, FAILED …) – ein Klick speichert sofort. */
function StatusWahl({ werte, aktuell, onWahl, gesperrt }: { werte: StatusWert[]; aktuell?: string; onWahl: (s: string) => void; gesperrt?: boolean }) {
  return (
    <div className="statuswahl">
      {werte.map((w) => (
        <button key={w.name} type="button" disabled={gesperrt} className={`sw-${statusKlasse(w.name)} ${aktuell === w.name ? 'an' : ''}`} onClick={() => aktuell !== w.name && onWahl(w.name)}>
          {w.name}
        </button>
      ))}
    </div>
  );
}

/** Textfeld, das beim Verlassen speichert, wenn sich etwas geändert hat. */
function TextFeld({ label, wert, onSpeichern, zeilen = 2, platzhalter, art = 'mehrzeilig', nieLeer, zusatz }: { label: string; wert: string; onSpeichern: (v: string) => Promise<unknown>; zeilen?: number; platzhalter?: string; art?: 'mehrzeilig' | 'text' | 'date'; nieLeer?: boolean; zusatz?: string }) {
  const [text, setText] = useState(wert);
  const [gespeichert, setGespeichert] = useState(wert);
  const [zustand, setZustand] = useState<Speichern>('ruhe');
  const [fehler, setFehler] = useState<string>();
  useEffect(() => { setText(wert); setGespeichert(wert); }, [wert]);
  const speichern = async () => {
    if (nieLeer && !text.trim()) { setText(gespeichert); return; } // leeren löscht nichts – alter Wert bleibt
    if (text === gespeichert) return;
    setZustand('laeuft');
    try {
      await onSpeichern(text);
      setGespeichert(text);
      setZustand('ok');
    } catch (e) {
      setFehler((e as Error).message);
      setZustand('fehler');
    }
  };
  return (
    <label className="textfeld">
      <span>{label}{zusatz && <small className="zusatz"> · {zusatz}</small>} <SpeicherHinweis zustand={text !== gespeichert && zustand !== 'laeuft' ? 'ruhe' : zustand} fehler={fehler} />{text !== gespeichert && zustand !== 'laeuft' && <span className="leise speicher">● ungespeichert</span>}</span>
      {art === 'mehrzeilig'
        ? <textarea rows={zeilen} value={text} placeholder={platzhalter} onChange={(e) => setText(e.target.value)} onBlur={speichern} />
        : <input type={art} value={text} placeholder={platzhalter} onChange={(e) => setText(e.target.value)} onBlur={speichern}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />}
    </label>
  );
}

/** Kommentar: zeigt den neuesten, neuer Text wird per Knopf als weiterer Eintrag ergänzt. */
function NeuerKommentar({ letzter, von, onSpeichern }: { letzter?: string; von: string; onSpeichern: (v: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [zustand, setZustand] = useState<Speichern>('ruhe');
  const [fehler, setFehler] = useState<string>();
  const speichern = async () => {
    if (!text.trim()) return;
    setZustand('laeuft');
    try {
      await onSpeichern(text);
      setText('');
      setZustand('ok');
    } catch (e) {
      setFehler((e as Error).message);
      setZustand('fehler');
    }
  };
  return (
    <div className="textfeld">
      <span>Kommentar <SpeicherHinweis zustand={zustand} fehler={fehler} /></span>
      {letzter && <div className="letzter-kommentar"><small className="leise">Aktuell{von && ` · ${von}`}</small><div>{letzter}</div></div>}
      <textarea rows={3} value={text} placeholder="Neuer Kommentar – wird mit Datum und Uhrzeit ergänzt, der bisherige bleibt im Verlauf"
        onChange={(e) => { setText(e.target.value); if (zustand !== 'laeuft') setZustand('ruhe'); }} />
      <div className="zeile" style={{ marginTop: 6 }}>
        <button className="btn klein" disabled={!text.trim() || zustand === 'laeuft'} onClick={speichern}>Kommentar hinzufügen</button>
        {text.trim() && <span className="leise speicher">● noch nicht gespeichert</span>}
      </div>
    </div>
  );
}

export default function Durchfuehren() {
  const { key = '', testKey = '' } = useParams();
  const z = useZugang();
  const nav = useNavigate();
  const qc = useQueryClient();
  const ex = useQuery({ queryKey: ['execution', key], queryFn: () => api.execution(key) });
  const werte = useQuery({ queryKey: ['status-werte'], queryFn: api.statusWerte, staleTime: 60 * 60_000 });
  const [laufend, setLaufend] = useState<string | null>(null); // welcher Status-Klick gerade speichert
  const [fehler, setFehler] = useState<unknown>(null);
  const [warnungen, setWarnungen] = useState<string[]>([]);

  const brot = <Brot><Link to="/">Start</Link> › <Link to={`/executions/${key}`}>{key}</Link> › {testKey}</Brot>;
  if (ex.isLoading || werte.isLoading) return <>{brot}<Laden /></>;
  if (ex.error || !ex.data) return <>{brot}<FehlerBox fehler={ex.error} /></>;
  const runs = ex.data.runs;
  const idx = runs.findIndex((x) => x.key === testKey);
  const r = runs[idx];
  if (!r) return <>{brot}<FehlerBox fehler={new Error(`${testKey} ist nicht in ${key} enthalten.`)} /></>;
  const sw = werte.data ?? { run: [], schritt: [] };
  const vorher = runs[idx - 1];
  const nachher = runs[idx + 1];

  /** Run bzw. Schritt im Cache aktualisieren, damit Übersichten den neuen Stand zeigen. */
  const runAendern = (patch: Partial<RunZeile>, schritt?: { id: string; patch: Partial<Schritt> }) => {
    qc.setQueryData<ExecDetail>(['execution', key], (alt) => alt && {
      ...alt,
      runs: alt.runs.map((x) => (x.key !== testKey ? x : {
        ...x, ...patch,
        steps: schritt ? x.steps.map((st) => (st.id === schritt.id ? { ...st, ...schritt.patch } : st)) : x.steps,
      })),
    });
    qc.invalidateQueries({ queryKey: ['plan'], refetchType: 'none' }); // Plan-Übersicht beim nächsten Öffnen neu laden
  };

  const runStatus = async (status: string) => {
    setLaufend('run'); setFehler(null);
    try {
      const st = await api.runStatus(r.runId!, status);
      runAendern({ status: st.status, startedOn: st.startedOn, finishedOn: st.finishedOn });
    } catch (e) { setFehler(e); }
    setLaufend(null);
  };

  const schrittStatus = async (st: Schritt, status: string) => {
    setLaufend(st.id!); setFehler(null);
    try {
      const neu = await api.schritt(r.runId!, st.id!, { status });
      runAendern(neu.status ? { status: neu.status, startedOn: neu.startedOn, finishedOn: neu.finishedOn } : {}, { id: st.id!, patch: { status } });
      setWarnungen(neu.warnungen);
    } catch (e) { setFehler(e); }
    setLaufend(null);
  };

  // Passt der Run-Status in Xray nicht zu den Schritten (z. B. PASSED, obwohl ein Schritt noch offen ist)?
  const soll = runStatusAusSchritten(r.steps.map((st) => st.status), sw.run.map((w) => w.name));
  const abweichung = !!soll && !!r.runId && statusKlasse(soll) !== statusKlasse(r.status);

  const kopf = kopfLesen(r.kommentar);
  const kopfSpeichern = (feld: Parameters<typeof kopfFeldSpeichern>[1]) => (v: string) =>
    kopfFeldSpeichern(r.runId!, feld, v, (text) => runAendern({ kommentar: text }));

  const offene = r.steps.filter((st) => statusKlasse(st.status ?? 'TO DO') === 'TODO' || statusKlasse(st.status ?? '') === 'EXECUTING');
  const passed = sw.schritt.find((w) => statusKlasse(w.name) === 'PASS')?.name ?? 'PASSED';
  const alleOffenenBestanden = async () => {
    for (const st of offene) await schrittStatus(st, passed);
  };

  return (
    <>
      {brot}
      <div className="karte">
        <div className="kopf">
          <div>
            <span className="badge b-TODO">Durchführung</span> <Badge status={r.status} />
            <h1 style={{ marginTop: 8 }}>{r.key} · {r.summary}</h1>
            <p className="leise" style={{ margin: 0 }}>Test {idx + 1} von {runs.length} in <Link to={`/executions/${key}`}>{key} · {ex.data.summary}</Link></p>
          </div>
          <div className="zeile">
            <button className="btn zweit" disabled={!vorher} onClick={() => nav(`/executions/${key}/tests/${vorher.key}`)}>‹ Vorheriger</button>
            <button className="btn zweit" disabled={!nachher} onClick={() => nav(`/executions/${key}/tests/${nachher.key}`)}>Nächster ›</button>
            <a className="btn zweit" href={jiraLink(z.data?.jiraBaseUrl, key)} target="_blank" rel="noreferrer">Execution in Jira ↗</a>
          </div>
        </div>
        <div className="meta">
          <div><b>Gestartet</b>{datum(r.startedOn)}</div>
          <div><b>Abgeschlossen</b>{datum(r.finishedOn)}</div>
          <div><b>Datei (Schritt 1 · Daten)</b><Datei name={r.dateiName} url={r.dateiUrl} link={r.link} /></div>
          <div><b>SharePoint-Prüfung</b><DateiCheckAnzeige check={r.check} titel={r.checkFehler} /></div>
        </div>
      </div>

      {!r.runId && <div className="hinweis warn">⚠️ Für diesen Test fehlt die Test-Run-ID – Änderungen können nicht nach Xray geschrieben werden.</div>}
      {abweichung && (
        <div className="hinweis warn zeile">
          <span>⚠️ In Xray steht der Test auf <b>{r.status}</b>, laut Schritten müsste er <b>{soll}</b> sein.</span>
          <button className="btn klein" disabled={!!laufend} onClick={() => runStatus(soll!)}>Auf {soll} korrigieren</button>
        </div>
      )}
      {fehler != null && <FehlerBox fehler={fehler} />}
      {warnungen.length > 0 && <div className="hinweis warn">⚠️ Xray meldet: {warnungen.join(' ')}</div>}

      <div className="kopf" style={{ margin: '4px 0 10px' }}>
        <h2 style={{ margin: 0 }}>Testschritte</h2>
        {offene.length > 0 && <button className="btn zweit" disabled={!!laufend || !r.runId} onClick={alleOffenenBestanden}>Alle {offene.length} offenen Schritte auf {passed}</button>}
      </div>
      {r.steps.map((st, i) => (
        <div key={st.id ?? i} className={`karte schritt s-${statusKlasse(st.status ?? 'TO DO')}`}>
          <div className="schritt-kopf">
            <span className="nr">{i + 1}</span>
            <StatusWahl werte={sw.schritt} aktuell={st.status} onWahl={(s) => schrittStatus(st, s)} gesperrt={!!laufend || !r.runId || !st.id} />
            {laufend === st.id && <span className="speicher leise"><span className="spin" /> speichert …</span>}
          </div>
          <div className="schritt-inhalt">
            <div><b>Action</b><div className="vorformat">{st.action || '–'}</div></div>
            <div><b>Data</b><div className="vorformat mono">{st.data || '–'}</div></div>
            <div><b>Expected Result</b><div className="vorformat">{st.result || '–'}</div></div>
          </div>
          {r.runId && st.id && (
            <div className="schritt-doku">
              <TextFeld label="Tatsächliches Ergebnis" wert={st.istErgebnis ?? ''} platzhalter="Was ist tatsächlich passiert?"
                onSpeichern={async (v) => { await api.schritt(r.runId!, st.id!, { istErgebnis: v }); runAendern({}, { id: st.id!, patch: { istErgebnis: v } }); }} />
              <TextFeld label="Kommentar" wert={st.kommentar ?? ''} platzhalter="z. B. IDoc-Nummer, Belegnummer, Auffälligkeiten"
                onSpeichern={async (v) => { await api.schritt(r.runId!, st.id!, { kommentar: v }); runAendern({}, { id: st.id!, patch: { kommentar: v } }); }} />
            </div>
          )}
        </div>
      ))}

      <div className="karte">
        <h2>Ergebnis und Angaben zum Testlauf</h2>
        <p className="leise" style={{ marginTop: 0, fontSize: 13 }}>Wird bei jeder Schritt-Änderung aus den Schritten abgeleitet (ein Schritt FAILED → FAILED, alle PASSED → PASSED, sonst EXECUTING bzw. TO DO). Hier kannst du ihn auch direkt setzen.</p>
        <div className="zeile" style={{ marginBottom: 12 }}>
          <StatusWahl werte={sw.run} aktuell={r.status} onWahl={runStatus} gesperrt={!!laufend || !r.runId} />
          {laufend === 'run' && <span className="speicher leise"><span className="spin" /> speichert …</span>}
        </div>
        {r.runId && (
          <>
            <p className="leise" style={{ margin: '0 0 8px', fontSize: 13 }}>Diese Angaben stehen im Kommentar des Test Runs in Xray. Ein neuer Wert wird mit Datum, Uhrzeit und Name oben ergänzt – nichts wird überschrieben. Angezeigt wird der neueste Wert.</p>
            <div className="kopf-raster">
              {KOPF_FELDER.map((f) => (
                <TextFeld key={f.id} label={f.label} art={'datum' in f && f.datum ? 'date' : 'text'} wert={kopf.aktuell[f.id] ?? ''} nieLeer
                  zusatz={vonText(kopf.von[f.id])} onSpeichern={kopfSpeichern(f.id)} />
              ))}
            </div>
            <NeuerKommentar letzter={kopf.aktuell.kommentar} von={vonText(kopf.von.kommentar)} onSpeichern={kopfSpeichern('kommentar')} />
            {kopf.eintraege.length > 0 && (
              <div className="kopf-verlauf">
                <h3>Verlauf <small className="leise">({kopf.eintraege.length} Einträge, neueste zuerst)</small></h3>
                {kopf.eintraege.map((e, i) => (
                  <div key={i} className={`kv-zeile ${e.feld === 'kommentar' ? 'kv-kommentar' : ''}`}>
                    <span className="kv-zeit">{vonText(e) || 'ohne Zeitstempel'}</span>
                    <b>{LABEL_KOPF[e.feld]}</b>
                    <span className="kv-wert">{e.wert}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="aktionen">
        <Link className="btn zweit" to={`/executions/${key}`}>Zur Execution</Link>
        {nachher
          ? <button className="btn" onClick={() => nav(`/executions/${key}/tests/${nachher.key}`)}>Weiter zum nächsten Test: {nachher.key} ›</button>
          : <Link className="btn" to={`/executions/${key}`}>Fertig – zur Übersicht</Link>}
      </div>
    </>
  );
}
