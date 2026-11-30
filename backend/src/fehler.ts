export class ApiFehler extends Error {
  constructor(
    public system: 'Jira' | 'Xray' | 'SharePoint' | 'Cockpit',
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Führt fn für alle Elemente mit begrenzter Parallelität aus. */
export async function mitLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const ergebnis: R[] = new Array(items.length);
  let i = 0;
  const arbeiter = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      ergebnis[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(arbeiter);
  return ergebnis;
}
