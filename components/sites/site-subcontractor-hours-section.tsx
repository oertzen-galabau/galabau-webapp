export type SiteSubcontractorHourRow = {
  id: string;
  logDate: string;
  companyName: string;
  workerName: string | null;
  workDescription: string | null;
  hours: number | null;
  billedAt: string | null;
};

type Props = {
  entries: SiteSubcontractorHourRow[];
};

export function SiteSubcontractorHoursSection({ entries }: Props) {
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2>Subunternehmer-Stunden</h2>
      <p className="muted">Stunden aus Std.-Lohn-Rapporten dieser Baustelle. Abgerechnete Einträge sind abgehakt.</p>

      {entries.length === 0 ? (
        <p className="muted">Noch keine Subunternehmer-Stunden erfasst.</p>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Firma</th>
                <th>Person</th>
                <th>Tätigkeit</th>
                <th>Std.</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const isBilled = Boolean(entry.billedAt);
                return (
                  <tr key={entry.id}>
                    <td>{entry.logDate}</td>
                    <td>{entry.companyName}</td>
                    <td>{entry.workerName?.trim() || '—'}</td>
                    <td>{entry.workDescription?.trim() || '—'}</td>
                    <td>
                      {entry.hours != null
                        ? entry.hours.toLocaleString('de-DE', { maximumFractionDigits: 2 })
                        : '—'}
                    </td>
                    <td>
                      <span className={`status-badge ${isBilled ? 'active' : 'travel'}`}>
                        {isBilled ? 'Abgehakt' : 'Offen'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}