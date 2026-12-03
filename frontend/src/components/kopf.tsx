import { useEffect, useState } from 'react';
import { api } from '../api';
import { KOPF_FELDER, kopfLesen, kopfSchreiben, type KopfFeldId } from '../../../backend/src/kopf';

export { KOPF_FELDER, kopfLesen, type KopfFeldId };

export const KOPF_ALLE: { id: KopfFeldId; label: string; datum?: boolean }[] = [{ id: 'kommentar', label: 'Kommentar' }, ...KOPF_FELDER];

const warteschlange = new Map<string, Promise<unknown>>();

/**
 * Ein Feld im Kopf-Kommentar ändern und den ganzen Kommentar in den Test Run schreiben.
 * Änderungen am selben Run laufen nacheinander; `aktuell` liest den Kommentar erst, wenn die Änderung dran ist,
 * und `fertig` legt das Ergebnis ab, bevor die nächste startet. So überschreiben sich schnell getippte Felder nicht.
 */
export function kopfFeldSpeichern(runId: string, aktuell: () => string | undefined, feld: KopfFeldId, wert: string, fertig: (text: string) => void) {
  const vorher = warteschlange.get(runId) ?? Promise.resolve();
  const job = vorher.catch(() => undefined).then(async () => {
    const text = kopfSchreiben({ ...kopfLesen(aktuell()), [feld]: wert });
    await api.runKommentar(runId, text);
    fertig(text);
  });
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
