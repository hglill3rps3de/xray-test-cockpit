// Kopf-Kommentar eines Test Runs: feste Felder als "Bezeichnung: Wert"-Zeilen, danach der freie Kommentar.
// So bleibt der Kommentar in Xray lesbar und das Cockpit kann die Felder wieder auslesen.
//
//   Paket OSIS Nummer: 4711
//   IDoc: 0000000123456
//   Beleg Status: gebucht
//
//   Freier Kommentar, gern mehrzeilig.

export const KOPF_FELDER = [
  { id: 'paketOsis', label: 'Paket OSIS Nummer' },
  { id: 'paketIdoc', label: 'Paket IDoc' },
  { id: 'paketDatum', label: 'Paket Datum', datum: true },
  { id: 'paketVariante', label: 'Paket Variante' },
  { id: 'idoc', label: 'IDoc' },
  { id: 'osis', label: 'OSIS Nummer' },
  { id: 'datum', label: 'Datum', datum: true },
  { id: 'belegStatus', label: 'Beleg Status' },
] as const;

export type KopfFeldId = (typeof KOPF_FELDER)[number]['id'] | 'kommentar';
export type Kopf = Partial<Record<KopfFeldId, string>>;

const norm = (s: string) => s.toLowerCase().replace(/[\s*_]/g, '');
const NACH_LABEL = new Map(KOPF_FELDER.map((f) => [norm(f.label), f.id]));

/** Kommentartext → Felder. Unbekannte Zeilen gehören zum freien Kommentar. */
export function kopfLesen(text?: string): Kopf {
  const k: Kopf = {};
  const rest: string[] = [];
  for (const zeile of (text ?? '').replace(/\r\n/g, '\n').split('\n')) {
    const m = zeile.match(/^\s*\**\s*([^:*]{2,40}?)\s*\**\s*:\s*\**\s*(.*?)\s*$/);
    const id = m && NACH_LABEL.get(norm(m[1]));
    if (id && k[id] === undefined) k[id] = m![2];
    else rest.push(zeile);
  }
  const kommentar = rest.join('\n').trim();
  if (kommentar) k.kommentar = kommentar;
  return k;
}

/** Felder → Kommentartext (leere Felder entfallen). */
export function kopfSchreiben(k: Kopf): string {
  const zeilen = KOPF_FELDER.filter((f) => k[f.id]?.trim()).map((f) => `${f.label}: ${k[f.id]!.trim().replace(/\s*\n\s*/g, ' ')}`);
  const kommentar = k.kommentar?.trim();
  return [zeilen.join('\n'), kommentar].filter(Boolean).join('\n\n');
}
