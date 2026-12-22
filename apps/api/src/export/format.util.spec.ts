import { formatExportDateTime } from './format.util';

it('prints export times in Thai time, whatever timezone the server runs in', () => {
  const text = formatExportDateTime('2026-12-21T18:30:00.000Z');
  expect(text).toContain('22 ธ.ค. 2569');
  expect(text).toContain('01:30');
});
