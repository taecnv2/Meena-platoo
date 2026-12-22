import { BadRequestException } from '@nestjs/common';
import type { WastePhotoType } from './schemas/waste-photo.schema';

/** The app shrinks photos to about 200 KB; this only stops something else being sent. */
export const MAX_WASTE_PHOTO_BYTES = 700 * 1024;

const DATA_URL =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export interface ParsedPhoto {
  contentType: WastePhotoType;
  data: string;
}

/** Checks a data URL by its real content, not only by the type it claims to be. */
export function parseWastePhoto(dataUrl: string): ParsedPhoto {
  // The length check comes first so a huge string is never run through the pattern.
  if (dataUrl.length > (MAX_WASTE_PHOTO_BYTES * 4) / 3 + 100) {
    throw new BadRequestException(
      'รูปใหญ่เกินไป กรุณาถ่ายใหม่หรือเลือกรูปอื่น',
    );
  }
  const match = DATA_URL.exec(dataUrl);
  if (!match) {
    throw new BadRequestException('รูปต้องเป็นไฟล์ JPG, PNG หรือ WebP');
  }
  const contentType = match[1] as WastePhotoType;
  const data = match[2];
  if (detectType(Buffer.from(data, 'base64')) !== contentType) {
    throw new BadRequestException('ไฟล์นี้ไม่ใช่รูปภาพ หรือไฟล์เสียหาย');
  }
  return { contentType, data };
}

function detectType(bytes: Buffer): WastePhotoType | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'image/jpeg';
  }
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return 'image/png';
  }
  if (
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}
