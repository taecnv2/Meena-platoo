import { ConflictException } from '@nestjs/common';
import { createWithCode } from './document-code.util';

const duplicate = Object.assign(new Error('E11000'), { code: 11000 });

describe('createWithCode', () => {
  beforeEach(() =>
    jest.useFakeTimers({ now: new Date('2026-12-31T18:00:00.000Z') }),
  );
  afterEach(() => jest.useRealTimers());

  it('numbers documents per Thai year', async () => {
    const count = jest.fn().mockResolvedValue(41);
    const code = await createWithCode({
      prefix: 'PO',
      count,
      create: (value) => Promise.resolve(value),
      conflictMessage: 'x',
    });
    expect(count).toHaveBeenCalledWith(/^PO-2027-/);
    expect(code).toBe('PO-2027-0042');
  });

  it('counts again when someone else took the number', async () => {
    const count = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const create = jest
      .fn()
      .mockRejectedValueOnce(duplicate)
      .mockImplementation((value: string) => Promise.resolve(value));
    await expect(
      createWithCode({ prefix: 'WS', count, create, conflictMessage: 'x' }),
    ).resolves.toBe('WS-2027-0003');
  });

  it('gives up after five tries, and at once on any other error', async () => {
    const count = jest.fn().mockResolvedValue(1);
    const taken = jest.fn().mockRejectedValue(duplicate);
    await expect(
      createWithCode({
        prefix: 'SC',
        count,
        create: taken,
        conflictMessage: 'ลองใหม่',
      }),
    ).rejects.toEqual(new ConflictException('ลองใหม่'));
    expect(taken).toHaveBeenCalledTimes(5);
    const broken = jest.fn().mockRejectedValue(new Error('down'));
    await expect(
      createWithCode({
        prefix: 'SC',
        count,
        create: broken,
        conflictMessage: 'x',
      }),
    ).rejects.toThrow('down');
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
