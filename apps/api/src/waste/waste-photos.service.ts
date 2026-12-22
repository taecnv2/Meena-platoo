import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  WastePhoto,
  type WastePhotoDocument,
} from './schemas/waste-photo.schema';
import { parseWastePhoto } from './waste-photo.util';

@Injectable()
export class WastePhotosService {
  constructor(
    @InjectModel(WastePhoto.name)
    private readonly photoModel: Model<WastePhotoDocument>,
  ) {}

  async save(wasteId: Types.ObjectId, dataUrl: string): Promise<void> {
    await this.photoModel.create({ wasteId, ...parseWastePhoto(dataUrl) });
  }

  async get(wasteId: string): Promise<{ dataUrl: string }> {
    const photo = await this.photoModel.findOne({ wasteId }).lean();
    if (!photo) {
      throw new NotFoundException('ไม่มีรูปแล้ว ระบบเก็บรูปไว้ 180 วัน');
    }
    return { dataUrl: `data:${photo.contentType};base64,${photo.data}` };
  }
}
