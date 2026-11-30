import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Brot, datum, FehlerBox, Laden } from '../components/ui';

const KEY = /\b([A-Z][A-Z0-9_]+-\d+)\b/i;
const ZULETZT = 'tc-zuletzt';

export function zuletztMerken(e: { key: string; typ: string; summary: string }) {
  try {
    const alt: typeof e[] = JSON.parse(localStorage.getItem(ZULETZT) ?? '[]');
    localStorage.setItem(ZULETZT, JSON.stringify([e, ...alt.filter((x) => x.key !== e.key)].slice(0, 6)));
  } catch { /* Speicher nicht verfügbar – egal */ }
}
function zuletzt(): { key: string; typ: string; summary: string }[] {
  try { return JSON.parse(localStorage.getItem(ZULETZT) ?? '[]'); } catch { return []; }
}
export const pfadFuer = (typ: string, key: string) => (/plan/i.test(typ) ? `/plans/${key}` : `/executions/${key}`);

export default function Start() {
  const [eingabe, setEingabe] = useState('');
  const [q, setQ] = useState('');
  const nav = useNavigate();
  useEffect(() => {
    const t = setTimeout(() => setQ(eingabe), 350);
    return () => clearTimeout(t);
  }, [eingabe]);
  const suche = useQuery({ queryKey: ['suche', q], queryFn: () => api.suche(q) });

  const oeffnen = () => {
    const key = eingabe.match(KEY)?.[1]?.toUpperCase();
    const treffer = suche.data?.find((t) => t.key === key) ?? (suche.data?.length === 1 ? suche.data[0] : undefined);
    if (treffer) nav(pfadFuer(treffer.typ, treffer.key));
  };

  const letzte = zuletzt();
  return (
    <>
      <Brot>Start</Brot>
      <div className="karte">
        <h1>Was möchtest du testen?</h1>
        <p className="leise" style={{ margin: '0 0 14px' }}>Key oder Jira-Link einfügen – oder nach Titel suchen.</p>
        <form className="zeile" onSubmit={(e) => { e.preventDefault(); oeffnen(); }}>
          <input autoFocus style={{ flex: 1, minWidth: 240 }} value={eingabe} onChange={(e) => setEingabe(e.target.value)}
            placeholder="z. B. TGTM2-3 oder https://….atlassian.net/browse/TGTM2-3" />
          <button className="btn" type="submit">Öffnen</button>
        </form>
      </div>

      {letzte.length > 0 && !eingabe && (
        <div className="karte">
          <h2>Zuletzt geöffnet</h2>
          <div className="chips">
            {letzte.map((l) => <Link key={l.key} className="chip" to={pfadFuer(l.typ, l.key)}>{l.key} · {l.summary}</Link>)}
          </div>
        </div>
      )}

      <div className="karte">
        <h2>Test Plans &amp; Test Executions</h2>
        {suche.isLoading && <Laden />}
        {suche.error && <FehlerBox fehler={suche.error} />}
        {suche.data && (
          <table>
            <thead><tr><th>Typ</th><th>Key</th><th>Titel</th><th>Status</th><th>Fix Version</th><th>Geändert</th></tr></thead>
            <tbody>
              {suche.data.map((t) => (
                <tr key={t.key} className="klick" onClick={() => nav(pfadFuer(t.typ, t.key))}>
                  <td><span className={`badge ${/plan/i.test(t.typ) ? 'b-EXECUTING' : 'b-TODO'}`}>{t.typ}</span></td>
                  <td className="mono"><Link to={pfadFuer(t.typ, t.key)}>{t.key}</Link></td>
                  <td>{t.summary}</td>
                  <td>{t.status}</td>
                  <td>{t.fixVersions.join(', ') || '–'}</td>
                  <td className="leise">{datum(t.updated)}</td>
                </tr>
              ))}
              {!suche.data.length && <tr><td colSpan={6} className="leise">Nichts gefunden.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
