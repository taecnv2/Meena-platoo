import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../config/configuration';

const API = 'https://api.line.me/v2/bot/message';
const TIMEOUT_MS = 10_000;

/** The two LINE Messaging API calls this app makes, plus the webhook signature check. */
@Injectable()
export class LineClientService {
  private readonly logger = new Logger(LineClientService.name);

  constructor(private readonly configService: ConfigService<AppConfig, true>) {}

  get isConfigured(): boolean {
    const { channelAccessToken, channelSecret } = this.credentials;
    return Boolean(channelAccessToken && channelSecret);
  }

  /** LINE signs the raw request body with the channel secret. */
  verifySignature(rawBody: Buffer, signature: string | undefined): boolean {
    const { channelSecret } = this.credentials;
    if (!channelSecret || !signature) {
      return false;
    }
    const expected = createHmac('sha256', channelSecret)
      .update(rawBody)
      .digest();
    const received = Buffer.from(signature, 'base64');
    return (
      received.length === expected.length && timingSafeEqual(received, expected)
    );
  }

  /** Returns null when sent, otherwise a Thai reason to show in the settings page. */
  push(to: string, text: string): Promise<string | null> {
    return this.post('push', { to, messages: [{ type: 'text', text }] });
  }

  async reply(replyToken: string, text: string): Promise<void> {
    await this.post('reply', {
      replyToken,
      messages: [{ type: 'text', text }],
    });
  }

  private async post(path: string, body: unknown): Promise<string | null> {
    try {
      const response = await fetch(`${API}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.credentials.channelAccessToken}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        return null;
      }
      this.logger.warn(
        `LINE ${path} failed: ${response.status} ${await response.text()}`,
      );
      return describeStatus(response.status);
    } catch (error) {
      this.logger.warn(
        `LINE ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 'ติดต่อ LINE ไม่ได้ ลองใหม่อีกครั้ง';
    }
  }

  private get credentials(): AppConfig['line'] {
    return this.configService.get('line', { infer: true });
  }
}

function describeStatus(status: number): string {
  switch (status) {
    case 401:
    case 403:
      return 'LINE ไม่รับ token นี้ กรุณาตรวจค่าที่ตั้งในเซิร์ฟเวอร์';
    case 429:
      return 'ข้อความของเดือนนี้ครบโควตาของ LINE แล้ว';
    case 400:
      return 'LINE ส่งไปที่ห้องนี้ไม่ได้ อาจเอาบอตออกจากกลุ่มแล้ว ลองเชื่อมใหม่';
    default:
      return `LINE ตอบกลับผิดปกติ (${status}) ลองใหม่อีกครั้ง`;
  }
}
