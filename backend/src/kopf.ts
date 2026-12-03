// Angaben zum Testlauf im Kommentar des Test Runs – als Protokoll, das nur wächst.
// Jede Änderung wird OBEN als neuer Eintrag mit Datum, Uhrzeit und Name angefügt; bestehender Text bleibt
// unverändert stehen. Je Feld gilt der neueste Eintrag als aktueller Wert.
//
//   [03.12.2026 14:32 · Jakob Knüttel] IDoc: 0000000123456
//
//   [03.12.2026 14:10 · Jakob Knüttel] Kommentar: Warte auf Rückmeldung
//   Buchhaltung meldet sich morgen
//
//   Beleg Status: in Prüfung          ← ältere Einträge ohne Zeitstempel werden auch gelesen
//
// Einträge sind durch eine Leerzeile getrennt; ein mehrzeiliger Kommentar steht ohne Leerzeilen darin.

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

export interface KopfEintrag {
  feld: KopfFeldId;
  wert: string;
  /** "03.12.2026 14:32" – fehlt bei älteren Einträgen ohne Zeitstempel */
  zeit?: string;
  wer?: string;
}

export interface KopfStand {
  /** neuester Wert je Feld */
  aktuell: Kopf;
  /** Zeitpunkt/Name des neuesten Werts je Feld */
  von: Partial<Record<KopfFeldId, { zeit?: string; wer?: string }>>;
  /** alle Einträge, neueste zuerst */
  eintraege: KopfEintrag[];
}

const LABEL: Record<KopfFeldId, string> = { kommentar: 'Kommentar', ...Object.fromEntries(KOPF_FELDER.map((f) => [f.id, f.label])) } as Record<KopfFeldId, string>;
const norm = (s: string) => s.toLowerCase().replace(/[\s*_]/g, '');
const NACH_LABEL = new Map((Object.entries(LABEL) as [KopfFeldId, string][]).map(([id, l]) => [norm(l), id]));

const KOPFZEILE = /^\[(\d{2}\.\d{2}\.\d{4} \d{2}:\d{2})(?:\s*·\s*([^\]]*?))?\]\s*([^:]{2,40}?)\s*:\s?(.*)$/;
const LABELZEILE = /^\s*\**\s*([^:*]{2,40}?)\s*\**\s*:\s*\**\s*(.*?)\s*$/;

/** Kommentartext → Einträge (neueste zuerst) und aktueller Wert je Feld. */
export function kopfLesen(text?: string): KopfStand {
  const eintraege: KopfEintrag[] = [];
  const bloecke = (text ?? '').replace(/\r\n/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  for (const block of bloecke) {
    const [erste, ...weitere] = block.split('\n');
    const k = erste.match(KOPFZEILE);
    const feld = k && NACH_LABEL.get(norm(k[3]));
    if (k && feld) {
      eintraege.push({ feld, wert: [k[4], ...weitere].join('\n').trim(), zeit: k[1], wer: k[2] || undefined });
      continue;
    }
    // Block ohne Zeitstempel (älteres Format oder von Hand in Xray geschrieben)
    const frei: string[] = [];
    for (const zeile of block.split('\n')) {
      const m = zeile.match(LABELZEILE);
      const f = m && NACH_LABEL.get(norm(m[1]));
      if (f && f !== 'kommentar') eintraege.push({ feld: f, wert: m![2] });
      else frei.push(f === 'kommentar' ? m![2] : zeile);
    }
    if (frei.join('').trim()) eintraege.push({ feld: 'kommentar', wert: frei.join('\n').trim() });
  }
  const aktuell: Kopf = {};
  const von: KopfStand['von'] = {};
  for (const e of eintraege) {
    if (aktuell[e.feld] !== undefined) continue;
    aktuell[e.feld] = e.wert;
    von[e.feld] = { zeit: e.zeit, wer: e.wer };
  }
  return { aktuell, von, eintraege };
}

/** "03.12.2026 14:32" in deutscher Zeit */
export function zeitstempel(d = new Date()) {
  const t = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (typ: string) => t.find((x) => x.type === typ)?.value ?? '';
  return `${g('day')}.${g('month')}.${g('year')} ${g('hour')}:${g('minute')}`;
}

/** Neuen Eintrag oben anfügen. Bestehender Text bleibt unverändert. Leere Werte werden nicht gespeichert. */
export function kopfAnfuegen(text: string | undefined, feld: KopfFeldId, wert: string, zeit: string, wer?: string): string {
  const w = wert.replace(/\r\n/g, '\n').replace(/\n\s*\n+/g, '\n').trim();
  if (!w) throw new Error('Leere Werte werden nicht gespeichert.');
  const name = wer?.replace(/[\]\n]/g, '').trim();
  const eintrag = `[${zeit}${name ? ` · ${name}` : ''}] ${LABEL[feld]}: ${w}`;
  const alt = (text ?? '').trim();
  return alt ? `${eintrag}\n\n${alt}` : eintrag;
}

export const istKopfFeld = (f: string): f is KopfFeldId => f in LABEL;
