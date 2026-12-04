import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { canAccess, requireTenantMember } from '@/lib/auth/session';
import { SubcontractorBillingRow } from '@/components/documentation/subcontractor-billing-row';

type PageProps = {
  searchParams: Promise<{ status?: string }>;
};

type StatusFilter = 'open' | 'billed' | 'all';

function parseStatus(raw: string | undefined): StatusFilter {
  if (raw === 'open' || raw === 'billed') return raw;
  return 'all';
}

export default async function SubunternehmerAbrechnungPage({ searchParams }: PageProps) {
  const ctx = await requireTenantMember();
  const canView =
    canAccess(ctx, 'documentation.settle_subcontractors') || canAccess(ctx, 'documentation.manage');
  if (!canView) {
    return <p className="muted">Keine Berechtigung.</p>;
  }

  const canSettle = canAccess(ctx, 'documentation.settle_subcontractors');
  const status = parseStatus((await searchParams).status);
  const supabase = await createClient();
  const tenantId = ctx.tenant!.id;

  let query = supabase
    .from('subcontractor_entries')
    .select(
      `
      id,
      company_name,
      worker_name,
      work_description,
      hours,
      billed_at,
      daily_logs!inner(log_date, site_id, sites(name))
    `,
    )
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (status === 'open') query = query.is('billed_at', null);
  if (status === 'billed') query = query.not('billed_at', 'is', null);

  const { data: rows } = await query.limit(500);

  const entries = (rows ?? []).map((row) => {
    const logRaw = row.daily_logs;
    const log = Array.isArray(logRaw) ? logRaw[0] : logRaw;
    const siteRaw = log?.sites;
    const site = Array.isArray(siteRaw) ? siteRaw[0] : siteRaw;
    return {
      id: row.id as string,
      logDate: (log?.log_date as string) ?? '—',
      siteName: (site?.name as string) ?? '—',
      companyName: row.company_name as string,
      workerName: row.worker_name as string | null,
      workDescription: row.work_description as string | null,
      hours: row.hours as number | null,
      billedAt: row.billed_at as string | null,
    };
  });

  entries.sort((a, b) => b.logDate.localeCompare(a.logDate));

  const filterLink = (value: StatusFilter, label: string) => {
    const href =
      value === 'all' ? '/app/dokumentation/subunternehmer' : `/app/dokumentation/subunternehmer?status=${value}`;
    const active = status === value;
    return (
      <Link
        href={href}
        className={`table-action-link${active ? ' table-action-link--active' : ''}`}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Subunternehmer abrechnen</h1>
          <p>Erfasste Subunternehmer-Stunden aus Std.-Lohn-Rapporten manuell als abgerechnet markieren.</p>
        </div>
        <Link href="/app/dokumentation" className="table-action-link">
          Zur Dokumentation
        </Link>
      </div>

      <section className="panel">
        <nav className="inline-actions documentation-list-filter" aria-label="Status filtern">
          {filterLink('open', 'Offen')}
          {filterLink('billed', 'Abgehakt')}
          {filterLink('all', 'Alle')}
        </nav>

        {entries.length === 0 ? (
          <p className="muted" style={{ marginTop: 16 }}>
            Keine Einträge für diesen Filter.
          </p>
        ) : (
          <div className="data-table-wrap" style={{ marginTop: 16 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Baustelle</th>
                  <th>Firma</th>
                  <th>Person</th>
                  <th>Tätigkeit</th>
                  <th>Std.</th>
                  <th>Status</th>
                  <th aria-label="Aktionen" />
                </tr>
              </thead>
              <tbody>
                {entries.map((row) => (
                  <SubcontractorBillingRow key={row.id} row={row} canSettle={canSettle} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}