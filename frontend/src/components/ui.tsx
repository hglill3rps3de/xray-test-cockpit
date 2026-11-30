import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { DateiCheck } from '../api';

/** Xray-Statusnamen ("PASSED", "TO DO", …) auf die vier Farbklassen abbilden. */
export function statusKlasse(s: string) {
  const u = s.toUpperCase();
  if (u.includes('PASS')) return 'PASS';
  if (u.includes('FAIL') || u.includes('ABORT')) return 'FAIL';
  if (u.includes('EXEC')) return 'EXECUTING';
  if (u.includes('TO DO') || u.includes('TODO')) return 'TODO';
  return 'ANDERE';
}

export const Badge = ({ status }: { status: string }) => <span className={`badge b-${statusKlasse(status)}`}>{status}</span>;

const CHECK: Record<DateiCheck, [string, string]> = {
  found: ['✅ gefunden', 'd-found'],
  'not-found': ['❌ nicht gefunden', 'd-not-found'],
  'missing-link': ['⚠️ kein Link', 'd-missing-link'],
  unchecked: ['– nicht geprüft', 'd-unchecked'],
  fehler: ['❗ Fehler', 'd-fehler'],
};
export const DateiCheckAnzeige = ({ check, titel }: { check: DateiCheck; titel?: string }) => (
  <span className={`datei ${CHECK[check][1]}`} title={titel}>{CHECK[check][0]}</span>
);

export const Datei = ({ name, url, link }: { name?: string; url?: string; link?: string }) =>
  name || link ? (
    <a className="mono" href={url ?? link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      {name ?? kurzLink(link!)}
    </a>
  ) : (
    <span className="leise">–</span>
  );

const kurzLink = (l: string) => decodeURIComponent(l.split('?')[0].split('/').pop() || l);

export const datum = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '–';

export const Laden = ({ text = 'Lade Daten …' }: { text?: string }) => (
  <div className="laden"><span className="spin" />{text}</div>
);

export function FehlerBox({ fehler }: { fehler: unknown }) {
  const e = fehler as { message?: string; status?: number };
  return (
    <div className="fehlerbox">
      <b>Das hat nicht geklappt.</b> {e?.message ?? String(fehler)}
      {e?.status === 428 && <> <Link to="/einstellungen">Zu den Einstellungen</Link></>}
    </div>
  );
}

export const Brot = ({ children }: { children: ReactNode }) => <div className="brot">{children}</div>;

export const jiraLink = (base: string | undefined, key: string) => (base ? `${base}/browse/${key}` : '#');
