import {
  addDays,
  businessDate,
  businessHour,
  businessYear,
  daysBetween,
  startOfBusinessWeek,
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

describe('business weeks and years', () => {
  it('starts the week on Monday', () => {
    expect(startOfBusinessWeek('2026-12-22')).toBe('2026-12-21');
    expect(startOfBusinessWeek('2026-12-21')).toBe('2026-12-21');
    expect(startOfBusinessWeek('2026-12-27')).toBe('2026-12-21');
  });
  it('numbers documents by the Thai year', () => {
    expect(businessYear(new Date('2026-12-31T18:00:00.000Z'))).toBe('2027');
  });
});
