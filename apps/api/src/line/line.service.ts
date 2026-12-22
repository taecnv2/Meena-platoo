import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomInt } from 'node:crypto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { businessDate } from '../common/utils/business-date.util';
import { DailyJobsService } from '../daily-jobs/daily-jobs.service';
import type {
  CreateLineRecipientDto,
  UpdateLineSettingsDto,
} from './dto/line.dto';
import { LineClientService } from './line-client.service';
import { dueSlot, reportDateFor } from './line-schedule.util';
import {
  LineSummaryService,
  topicsFor,
  type SummarySection,
} from './line-summary.service';
import {
  LineRecipient,
  LineRecipientDocument,
  type LineAudience,
} from './schemas/line-recipient.schema';
import {
  LINE_TOPICS,
  LineSettings,
  LineSettingsDocument,
  type LineSendTime,
  type LineTopic,
} from './schemas/line-settings.schema';

const KEY = 'default';
const CHECK_EVERY_MS = 5 * 60 * 1000;
const FIRST_CHECK_MS = 45 * 1000;
const CODE_TTL_MS = 24 * 60 * 60 * 1000;
const CODE_PREFIX = 'MEENA-';
/** Without 0/O and 1/I/L, which people mix up when typing. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface LineSettingsValues {
  isEnabled: boolean;
  sendTime: LineSendTime;
  topics: LineTopic[];
}

export interface LineRecipientView {
  _id: string;
  name: string;
  audience: LineAudience;
  isConnected: boolean;
  /** To type in the LINE chat; null once connected or expired. */
  linkCode: string | null;
  lastSentAt: Date | null;
  lastError: string | null;
}

export interface LineOverview {
  isConfigured: boolean;
  settings: LineSettingsValues;
  recipients: LineRecipientView[];
}

interface LineEvent {
  type: string;
  replyToken?: string;
  source?: { type: string; userId?: string; groupId?: string; roomId?: string };
  message?: { type: string; text?: string };
}

/** Settings, recipients and the daily send of the LINE summary. */
@Injectable()
export class LineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LineService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @InjectModel(LineSettings.name)
    private readonly settingsModel: Model<LineSettingsDocument>,
    @InjectModel(LineRecipient.name)
    private readonly recipientModel: Model<LineRecipientDocument>,
    private readonly client: LineClientService,
    private readonly summaryService: LineSummaryService,
    private readonly dailyJobsService: DailyJobsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  onModuleInit(): void {
    if (!this.client.isConfigured) {
      return;
    }
    this.timers = [
      setTimeout(() => void this.sendIfDue(), FIRST_CHECK_MS),
      setInterval(() => void this.sendIfDue(), CHECK_EVERY_MS),
    ];
    this.timers.forEach((timer) => timer.unref());
  }

  onModuleDestroy(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  async getOverview(): Promise<LineOverview> {
    const [settings, recipients] = await Promise.all([
      this.getSettings(),
      this.recipientModel.find().sort({ createdAt: 1 }).lean(),
    ]);
    return {
      isConfigured: this.client.isConfigured,
      settings,
      recipients: recipients.map(toView),
    };
  }

  /** Every topic for the report the chosen send time would carry; the page shows the ticked ones. */
  getPreview(
    sendTime: LineSendTime,
    now: Date = new Date(),
  ): Promise<SummarySection[]> {
    return this.summaryService.build(
      [...LINE_TOPICS],
      reportDateFor(businessDate(now), sendTime),
    );
  }

  async updateSettings(
    dto: UpdateLineSettingsDto,
    userId: string,
    now: Date = new Date(),
  ): Promise<LineSettingsValues> {
    const before = await this.getSettings();
    if (!before.isEnabled || before.sendTime !== dto.sendTime) {
      // Today's time may already have passed: start with the next one instead of sending at once.
      const slot = dueSlot(now, dto.sendTime);
      if (slot) {
        await this.dailyJobsService.claim(jobKey(slot.slotDate));
      }
    }
    await this.settingsModel.updateOne(
      { key: KEY },
      { $set: { ...dto } },
      { upsert: true },
    );
    await this.auditLogsService.log({
      userId,
      action: 'LINE_SETTINGS_UPDATED',
      entity: 'LineSettings',
      before: { ...before },
      after: { ...dto },
    });
    return this.getSettings();
  }

  async addRecipient(
    dto: CreateLineRecipientDto,
    userId: string,
  ): Promise<LineRecipientView> {
    const created = await this.recipientModel.create({ ...dto, ...newCode() });
    await this.logRecipient(userId, created._id.toString(), null, { ...dto });
    return toView(created.toObject());
  }

  /** A fresh code, to connect again or because the last one expired. */
  async renewCode(id: string): Promise<LineRecipientView> {
    const updated = await this.recipientModel
      .findByIdAndUpdate(
        id,
        { $set: { targetId: null, lastError: null, ...newCode() } },
        { returnDocument: 'after' },
      )
      .lean();
    if (!updated) {
      throw new NotFoundException('ไม่พบผู้รับนี้');
    }
    return toView(updated);
  }

  async removeRecipient(
    id: string,
    userId: string,
  ): Promise<{ deleted: true }> {
    const removed = await this.recipientModel.findByIdAndDelete(id).lean();
    if (!removed) {
      throw new NotFoundException('ไม่พบผู้รับนี้');
    }
    await this.logRecipient(
      userId,
      id,
      { name: removed.name, audience: removed.audience },
      null,
    );
    return { deleted: true };
  }

  async sendTest(id: string): Promise<LineRecipientView> {
    if (!this.client.isConfigured) {
      throw new BadRequestException(NOT_CONFIGURED);
    }
    const recipient = await this.recipientModel.findById(id).lean();
    if (!recipient) {
      throw new NotFoundException('ไม่พบผู้รับนี้');
    }
    if (!recipient.targetId) {
      throw new BadRequestException('ผู้รับนี้ยังไม่ได้เชื่อมกับ LINE');
    }
    const settings = await this.getSettings();
    const reportDate = reportDateFor(businessDate(), settings.sendTime);
    const sections = await this.summaryService.build(
      topicsFor(recipient.audience, settings.topics),
      reportDate,
    );
    const error = await this.deliver(
      recipient,
      `[ข้อความทดสอบ]\n${this.summaryService.toText(reportDate, sections)}`,
    );
    if (error) {
      throw new BadRequestException(error);
    }
    return toView((await this.recipientModel.findById(id).lean())!);
  }

  /** Runs every few minutes; the claimed key makes it one send per day. */
  async sendIfDue(now: Date = new Date()): Promise<void> {
    try {
      const settings = await this.getSettings();
      const slot = settings.isEnabled ? dueSlot(now, settings.sendTime) : null;
      if (!slot || !this.client.isConfigured) {
        return;
      }
      const recipients = await this.recipientModel
        .find({ targetId: { $ne: null } })
        .lean();
      if (
        recipients.length === 0 ||
        !(await this.dailyJobsService.claim(jobKey(slot.slotDate)))
      ) {
        return;
      }
      const sections = await this.summaryService.build(
        settings.topics,
        slot.reportDate,
      );
      for (const recipient of recipients) {
        const allowed = topicsFor(recipient.audience, settings.topics);
        const visible = sections.filter((section) =>
          allowed.includes(section.topic),
        );
        if (visible.length > 0) {
          await this.deliver(
            recipient,
            this.summaryService.toText(slot.reportDate, visible),
          );
        }
      }
    } catch (error) {
      this.logger.error(
        'Failed to send the LINE summary',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  /** Called by LINE. The signature proves the sender; the typed code proves which recipient. */
  async handleWebhook(events: LineEvent[]): Promise<void> {
    for (const event of events) {
      const targetId =
        event.source?.groupId ?? event.source?.roomId ?? event.source?.userId;
      if (!targetId) {
        continue;
      }
      if (event.type === 'leave' || event.type === 'unfollow') {
        await this.recipientModel.updateMany(
          { targetId },
          {
            $set: {
              targetId: null,
              lastError: 'บอตถูกเอาออกจากห้องแชต ต้องเชื่อมใหม่',
            },
          },
        );
        continue;
      }
      const code = event.message?.text
        ?.toUpperCase()
        .match(/MEENA-[A-Z0-9]{6}/);
      if (event.type !== 'message' || !code) {
        continue;
      }
      const linked = await this.recipientModel
        .findOneAndUpdate(
          { linkCode: code[0], linkCodeExpiresAt: { $gt: new Date() } },
          {
            $set: {
              targetId,
              linkCode: null,
              linkCodeExpiresAt: null,
              lastError: null,
            },
          },
          { returnDocument: 'after' },
        )
        .lean();
      if (event.replyToken) {
        await this.client.reply(
          event.replyToken,
          linked
            ? `เชื่อมกับระบบสต๊อกแล้วในชื่อ "${linked.name}" จะส่งสรุปร้านมาที่ห้องนี้ทุกวัน`
            : 'รหัสนี้ใช้ไม่ได้หรือหมดอายุแล้ว กรุณาขอรหัสใหม่จากหน้า สรุปเข้า LINE',
        );
      }
    }
  }

  private async getSettings(): Promise<LineSettingsValues> {
    const saved = await this.settingsModel.findOne({ key: KEY }).lean();
    return {
      isEnabled: saved?.isEnabled ?? false,
      sendTime: saved?.sendTime ?? '07:00',
      topics: saved?.topics ?? ['SALES', 'REORDER', 'EXPIRY', 'OVERUSE'],
    };
  }

  private async deliver(
    recipient: LineRecipient & { _id: Types.ObjectId },
    text: string,
  ): Promise<string | null> {
    const error = await this.client.push(recipient.targetId!, text);
    await this.recipientModel.updateOne(
      { _id: recipient._id },
      {
        $set: {
          lastError: error,
          ...(error === null && { lastSentAt: new Date() }),
        },
      },
    );
    return error;
  }

  private logRecipient(
    userId: string,
    entityId: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
  ): Promise<void> {
    return this.auditLogsService.log({
      userId,
      action: 'LINE_SETTINGS_UPDATED',
      entity: 'LineRecipient',
      entityId,
      before,
      after,
    });
  }
}

const NOT_CONFIGURED =
  'ยังไม่ได้ตั้งค่า LINE Official Account ในเซิร์ฟเวอร์ (LINE_CHANNEL_ACCESS_TOKEN และ LINE_CHANNEL_SECRET)';

function jobKey(slotDate: string): string {
  return `line:${slotDate}`;
}

function newCode(): Pick<LineRecipient, 'linkCode' | 'linkCodeExpiresAt'> {
  const code = Array.from(
    { length: 6 },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('');
  return {
    linkCode: `${CODE_PREFIX}${code}`,
    linkCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
  };
}

/** LINE's own ids stay on the server. */
function toView(
  row: LineRecipient & { _id: Types.ObjectId },
): LineRecipientView {
  const isCodeValid =
    row.linkCodeExpiresAt !== null && row.linkCodeExpiresAt > new Date();
  return {
    _id: row._id.toString(),
    name: row.name,
    audience: row.audience,
    isConnected: row.targetId !== null,
    linkCode: isCodeValid ? row.linkCode : null,
    lastSentAt: row.lastSentAt,
    lastError: row.lastError,
  };
}
