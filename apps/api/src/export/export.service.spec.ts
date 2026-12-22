import { ExportService } from './export.service';

it('dates an exported file by the Thai day', () => {
  jest.useFakeTimers({ now: new Date('2026-12-21T23:00:00.000Z') });
  const file = new ExportService({} as never).streamableFile(
    Buffer.from(''),
    'report-cost',
    'csv',
  );
  expect(file.getHeaders().disposition).toContain('2026-12-22');
  jest.useRealTimers();
});
