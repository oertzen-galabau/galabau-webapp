export type PayrollBookingDbRow = {
  user_id: string;
  booking_code: string;
  unit: string;
  quantity: number | string;
  profiles?:
    | { first_name: string; last_name: string }
    | { first_name: string; last_name: string }[]
    | null;
};

export type AggregatedMonthBookingRow = {
  user_id: string;
  booking_code: string;
  unit: string;
  total: number;
  first_name: string;
  last_name: string;
  label: string;
};

function profileName(profileRaw: PayrollBookingDbRow['profiles']) {
  const profile = (Array.isArray(profileRaw) ? profileRaw[0] : profileRaw) as
    | { first_name: string; last_name: string }
    | null
    | undefined;
  return {
    first_name: profile?.first_name ?? '—',
    last_name: profile?.last_name ?? '',
  };
}

export function aggregatePayrollBookingsForMonth(
  bookings: PayrollBookingDbRow[],
  codeLabels: Record<string, string>,
): AggregatedMonthBookingRow[] {
  const aggregated = new Map<string, AggregatedMonthBookingRow>();
  for (const b of bookings) {
    const { first_name, last_name } = profileName(b.profiles);
    const key = `${b.user_id}:${b.booking_code}:${b.unit}`;
    const existing = aggregated.get(key);
    const qty = Number(b.quantity);
    if (existing) {
      existing.total += qty;
    } else {
      aggregated.set(key, {
        user_id: b.user_id,
        booking_code: b.booking_code,
        unit: b.unit,
        total: qty,
        first_name,
        last_name,
        label: codeLabels[b.booking_code] ?? b.booking_code,
      });
    }
  }

  return [...aggregated.values()].sort((a, b) => {
    const nameA = `${a.last_name}${a.first_name}`;
    const nameB = `${b.last_name}${b.first_name}`;
    if (nameA !== nameB) return nameA.localeCompare(nameB, 'de');
    return a.booking_code.localeCompare(b.booking_code, 'de');
  });
}

export function formatBookingQuantity(total: number, unit: string): string {
  return unit === 'eur' ? `${total.toFixed(2)} €` : `${total.toFixed(2)} Std.`;
}

export function bookingRowsForUser(rows: AggregatedMonthBookingRow[], userId: string) {
  return rows.filter((r) => r.user_id === userId);
}

export function sumBookingsByUnit(rows: AggregatedMonthBookingRow[]): { unit: string; total: number }[] {
  const sums = new Map<string, number>();
  for (const row of rows) {
    sums.set(row.unit, (sums.get(row.unit) ?? 0) + row.total);
  }
  return [...sums.entries()]
    .map(([unit, total]) => ({ unit, total }))
    .sort((a, b) => a.unit.localeCompare(b.unit));
}

export function bookingsPdfFilename(month: string, lastName: string): string {
  const slug = lastName.trim().replace(/\s+/g, '-').replace(/[^\w-äöüÄÖÜß-]/gi, '') || 'mitarbeiter';
  return `buchungen-${slug}-${month}.pdf`;
}

export function formatBookingMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}