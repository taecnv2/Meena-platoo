import type { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type { AppConfig } from '../config/configuration';
import { LineClientService } from './line-client.service';

function client(channelSecret: string): LineClientService {
  return new LineClientService({
    get: () => ({ channelSecret, channelAccessToken: 'token' }),
  } as unknown as ConfigService<AppConfig, true>);
}

describe('LineClientService.verifySignature', () => {
  const body = Buffer.from('{"events":[]}');
  const sign = (secret: string) =>
    createHmac('sha256', secret).update(body).digest('base64');

  it("accepts LINE's signature over the raw body", () => {
    expect(client('s3cret').verifySignature(body, sign('s3cret'))).toBe(true);
  });
  it('refuses a wrong, missing or truncated signature', () => {
    expect(client('s3cret').verifySignature(body, sign('other'))).toBe(false);
    expect(client('s3cret').verifySignature(body, undefined)).toBe(false);
    expect(client('s3cret').verifySignature(body, 'AAAA')).toBe(false);
  });
  it('refuses everything while no secret is configured', () => {
    expect(client('').verifySignature(body, sign(''))).toBe(false);
  });
});
