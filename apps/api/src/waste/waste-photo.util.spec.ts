import { BadRequestException } from '@nestjs/common';
import { MAX_WASTE_PHOTO_BYTES, parseWastePhoto } from './waste-photo.util';

const dataUrl = (type: string, bytes: Buffer) =>
  `data:${type};base64,${bytes.toString('base64')}`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe('parseWastePhoto', () => {
  it('accepts a photo and splits it for storage', () => {
    expect(parseWastePhoto(dataUrl('image/jpeg', JPEG))).toEqual({
      contentType: 'image/jpeg',
      data: JPEG.toString('base64'),
    });
  });

  it.each([
    ['a type that is not a photo', dataUrl('image/svg+xml', JPEG)],
    [
      'another file calling itself a photo',
      dataUrl('image/jpeg', Buffer.from('<script>')),
    ],
    ['a photo with the wrong type', dataUrl('image/png', JPEG)],
    ['something that is not a data URL', 'https://example.com/a.jpg'],
    [
      'a photo that is too large',
      dataUrl(
        'image/jpeg',
        Buffer.concat([JPEG, Buffer.alloc(MAX_WASTE_PHOTO_BYTES + 500)]),
      ),
    ],
  ])('refuses %s', (_name, value) => {
    expect(() => parseWastePhoto(value)).toThrow(BadRequestException);
  });
});
