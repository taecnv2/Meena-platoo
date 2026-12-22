import {
  addDays,
  businessDate,
  businessHour,
  daysBetween,
} from './business-date.util';

describe('business dates', () => {
  it('follows Bangkok, not the server clock', () => {
    const lateUtc = new Date('2026-12-21T18:30:00Z');
    expect(businessDate(lateUtc)).toBe('2026-12-22');
    expect(businessHour(lateUtc)).toBe(1);
  });

  it('counts days across a month end', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-12-22', '2026-12-20')).toBe(-2);
  });
});
