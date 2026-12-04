export type SubcontractorBilledSnapshot = {
  group_key: string | null;
  worker_name: string | null;
  company_name: string;
  partner_id: string | null;
  billed_at: string | null;
  billed_by: string | null;
};

export type SubcontractorBilledMatchInput = {
  groupKey: string;
  workerName: string | null;
  companyName: string;
  partnerId: string | null;
};

function norm(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase();
}

/** Stellt billed_* nach Rapport-Replace wieder her, wenn dieselbe Person in der Gruppe bleibt. */
export function matchSubcontractorBilledStatus(
  row: SubcontractorBilledMatchInput,
  previous: SubcontractorBilledSnapshot[],
): Pick<SubcontractorBilledSnapshot, 'billed_at' | 'billed_by'> | null {
  const worker = norm(row.workerName);
  if (!worker) return null;

  const billedPrevious = previous.filter((p) => p.billed_at != null);
  if (billedPrevious.length === 0) return null;

  const groupKey = norm(row.groupKey);
  if (groupKey) {
    for (const prev of billedPrevious) {
      if (norm(prev.worker_name) !== worker) continue;
      if (norm(prev.group_key) === groupKey) {
        return { billed_at: prev.billed_at, billed_by: prev.billed_by };
      }
    }
  }

  for (const prev of billedPrevious) {
    if (norm(prev.worker_name) !== worker) continue;
    const partnerMatch =
      row.partnerId && prev.partner_id
        ? row.partnerId === prev.partner_id
        : norm(prev.company_name) === norm(row.companyName);
    if (partnerMatch) {
      return { billed_at: prev.billed_at, billed_by: prev.billed_by };
    }
  }

  return null;
}