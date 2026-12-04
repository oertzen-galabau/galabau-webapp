import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aggregatePayrollBookingsForMonth,
  bookingRowsForUser,
  bookingsPdfFilename,
  formatBookingQuantity,
  sumBookingsByUnit,
} from '@/lib/payroll/aggregate-month-bookings';

describe('aggregate-month-bookings', () => {
  it('aggregiert nach user, code und unit', () => {
    const rows = aggregatePayrollBookingsForMonth(
      [
        {
          user_id: 'u1',
          booking_code: '1000',
          unit: 'hours',
          quantity: 4,
          profiles: { first_name: 'Anna', last_name: 'Müller' },
        },
        {
          user_id: 'u1',
          booking_code: '1000',
          unit: 'hours',
          quantity: 2.5,
          profiles: { first_name: 'Anna', last_name: 'Müller' },
        },
        {
          user_id: 'u2',
          booking_code: '8110',
          unit: 'hours',
          quantity: 8,
          profiles: { first_name: 'Bob', last_name: 'Schmidt' },
        },
      ],
      { '1000': 'Normal', '8110': 'Schlechtwetter' },
    );

    assert.equal(rows.length, 2);
    const anna = rows.find((r) => r.user_id === 'u1');
    assert.equal(anna?.total, 6.5);
    assert.equal(anna?.label, 'Normal');
    assert.equal(bookingRowsForUser(rows, 'u2').length, 1);
  });

  it('formatiert Stunden und Euro', () => {
    assert.equal(formatBookingQuantity(6.5, 'hours'), '6.50 Std.');
    assert.equal(formatBookingQuantity(12.345, 'eur'), '12.35 €');
  });

  it('summiert je Einheit', () => {
    assert.deepEqual(
      sumBookingsByUnit([
        {
          user_id: 'u1',
          booking_code: 'a',
          unit: 'hours',
          total: 3,
          first_name: 'A',
          last_name: 'B',
          label: 'x',
        },
        {
          user_id: 'u1',
          booking_code: 'b',
          unit: 'hours',
          total: 2,
          first_name: 'A',
          last_name: 'B',
          label: 'y',
        },
        {
          user_id: 'u1',
          booking_code: 'c',
          unit: 'eur',
          total: 10,
          first_name: 'A',
          last_name: 'B',
          label: 'z',
        },
      ]),
      [
        { unit: 'eur', total: 10 },
        { unit: 'hours', total: 5 },
      ],
    );
  });

  it('baut Dateinamen aus Nachname und Monat', () => {
    assert.match(bookingsPdfFilename('2026-03', 'Müller'), /^buchungen-Müller-2026-03\.pdf$/);
  });
});