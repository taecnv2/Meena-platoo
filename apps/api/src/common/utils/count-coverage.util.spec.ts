import { lastSalesDayCounted } from './count-coverage.util';

const at = (time: string) => new Date(`2026-12-21T${time}:00+07:00`);

describe('lastSalesDayCounted', () => {
  it('an evening count reflects the same day', () => {
    expect(lastSalesDayCounted(at('22:15'))).toBe('2026-12-21');
  });
  it('a morning count reflects only the day before', () => {
    expect(lastSalesDayCounted(at('09:00'))).toBe('2026-12-20');
  });
  it('a count just after midnight belongs to the day that ended', () => {
    expect(lastSalesDayCounted(at('00:30'))).toBe('2026-12-20');
  });
});
