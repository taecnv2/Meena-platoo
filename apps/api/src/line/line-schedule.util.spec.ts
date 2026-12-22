import { dueSlot } from './line-schedule.util';
import { topicsFor } from './line-summary.service';

const at = (time: string) => new Date(`${time}:00+07:00`);

describe('dueSlot', () => {
  it('is not due before the time', () => {
    expect(dueSlot(at('2026-12-22T06:59'), '07:00')).toBeNull();
  });
  it('a morning send reports on yesterday', () => {
    expect(dueSlot(at('2026-12-22T07:05'), '07:00')).toEqual({
      slotDate: '2026-12-22',
      reportDate: '2026-12-21',
    });
  });
  it('an evening send reports on the same day, even when it goes out past midnight', () => {
    expect(dueSlot(at('2026-12-22T01:00'), '22:30')).toEqual({
      slotDate: '2026-12-21',
      reportDate: '2026-12-21',
    });
  });
  it('drops a send that is long overdue', () => {
    expect(dueSlot(at('2026-12-22T18:00'), '07:00')).toBeNull();
  });
});

describe('topicsFor', () => {
  it('keeps money away from everyone but the owner', () => {
    const topics = ['SALES', 'REORDER', 'OVERUSE'] as const;
    expect(topicsFor('OWNER', [...topics])).toEqual([...topics]);
    expect(topicsFor('PURCHASING', [...topics])).toEqual(['REORDER']);
  });
});
