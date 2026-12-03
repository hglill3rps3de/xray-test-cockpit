import { useEffect, useState } from 'react';
import { api } from '../api';
import { KOPF_FELDER, kopfLesen, type KopfFeldId, type KopfStand } from '../../../backend/src/kopf';

export { KOPF_FELDER, kopfLesen, type KopfFeldId, type KopfStand };

export const KOPF_ALLE: { id: KopfFeldId; label: string; datum?: boolean }[] = [{ id: 'kommentar', label: 'Kommentar' }, ...KOPF_FELDER];
export const LABEL_KOPF = Object.fromEntries(KOPF_ALLE.map((f) => [f.id, f.label])) as Record<KopfFeldId, string>;

/** "zuletzt 03.12.2026 14:32 · Name" */
export const vonText = (v?: { zeit?: string; wer?: string }) => (v?.zeit ? `${v.zeit}${v.wer ? ` · ${v.wer}` : ''}` : v ? 'ohne Zeitstempel' : '');

const warteschlange = new Map<string, Promise<unknown>>();

/**
 * Neue Angabe als Eintrag mit Datum/Uhrzeit oben in den Run-Kommentar schreiben (nichts wird überschrieben).
 * Änderungen am selben Run laufen nacheinander; `fertig` erhält den neuen Kommentartext.
 */
export function kopfFeldSpeichern(runId: string, feld: KopfFeldId, wert: string, fertig: (text: string) => void) {
  const vorher = warteschlange.get(runId) ?? Promise.resolve();
  const job = vorher.catch(() => undefined).then(async () => fertig((await api.kopfEintrag(runId, feld, wert)).kommentar));
  warteschlange.set(runId, job);
  return job;
}

type Zustand = 'ruhe' | 'laeuft' | 'ok' | 'fehler';

/** Kompaktes Eingabefeld für Tabellenzellen: speichert beim Verlassen, zeigt den Zustand als Rahmenfarbe. */
export function ZellenFeld({ wert, datum, mehrzeilig, onSpeichern, titel }: {
  wert: string; datum?: boolean; mehrzeilig?: boolean; titel?: string; onSpeichern: (v: string) => Promise<unknown>;
}) {
  const [text, setText] = useState(wert);
  const [gespeichert, setGespeichert] = useState(wert);
  const [zustand, setZustand] = useState<Zustand>('ruhe');
  const [fehler, setFehler] = useState<string>();
  useEffect(() => { setText(wert); setGespeichert(wert); }, [wert]);
  const speichern = async () => {
    if (!text.trim()) { setText(gespeichert); return; } // leeren löscht nichts – alter Wert bleibt
    if (text === gespeichert) return;
    setZustand('laeuft');
    try {
      await onSpeichern(text);
      setGespeichert(text);
      setZustand('ok');
      setTimeout(() => setZustand((z) => (z === 'ok' ? 'ruhe' : z)), 1500);
    } catch (e) {
      setFehler((e as Error).message);
      setZustand('fehler');
    }
  };
  const props = {
    className: `zellenfeld z-${text !== gespeichert && zustand !== 'laeuft' ? 'offen' : zustand}`,
    value: text,
    title: zustand === 'fehler' ? `Nicht gespeichert: ${fehler}` : titel,
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onBlur: speichern,
  };
  return mehrzeilig
    ? <textarea rows={1} {...props} onChange={(e) => setText(e.target.value)} />
    : <input type={datum ? 'date' : 'text'} {...props} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}
