import { normalizeBarcode } from './barcode.util';

describe('normalizeBarcode', () => {
  it('reads a UPC the same with or without the leading zero', () => {
    expect(normalizeBarcode('0012345678905')).toBe('012345678905');
    expect(normalizeBarcode(' 012345678905 ')).toBe('012345678905');
  });
  it('keeps a Thai EAN-13 as it is', () => {
    expect(normalizeBarcode('8850999220017')).toBe('8850999220017');
  });
});
