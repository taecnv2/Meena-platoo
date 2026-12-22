import type { RequestUser } from '../common/types/authenticated-request';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { HELP_ARTICLES, POPULAR_ARTICLE_IDS } from './help-articles';
import type { HelpAiService } from './help-ai.service';
import { searchArticles } from './help-search.util';
import { HelpService } from './help.service';

const kitchenStaff: RequestUser = {
  id: 'u1',
  username: 'cook',
  roleId: 'r1',
  roleName: 'พนักงานครัว',
  permissions: [
    PERMISSION_CODES.REQUISITION_READ,
    PERMISSION_CODES.REQUISITION_CREATE,
    PERMISSION_CODES.INVENTORY_READ,
  ],
  zoneIds: ['z1'],
  isSuperScope: false,
  mustChangePassword: false,
};

function makeAi(overrides: Partial<HelpAiService> = {}): HelpAiService {
  return {
    isEnabled: () => false,
    tryConsume: () => true,
    answer: jest.fn(),
    ...overrides,
  } as unknown as HelpAiService;
}

describe('help articles', () => {
  it('have unique ids and only reference existing articles', () => {
    const ids = HELP_ARTICLES.map((article) => article.id);
    expect(new Set(ids).size).toBe(ids.length);
    const known = new Set(ids);
    for (const article of HELP_ARTICLES) {
      for (const related of article.related ?? []) {
        expect(known.has(related)).toBe(true);
      }
      expect(article.steps.length).toBeGreaterThan(0);
    }
    for (const id of POPULAR_ARTICLE_IDS) {
      expect(known.has(id)).toBe(true);
    }
  });

  it('only use known permission codes', () => {
    const codes = new Set<string>(Object.values(PERMISSION_CODES));
    for (const article of HELP_ARTICLES) {
      for (const code of article.permissions ?? []) {
        expect(codes.has(code)).toBe(true);
      }
    }
  });
});

describe('searchArticles', () => {
  it.each([
    ['เบิกสินค้าทำอย่างไร', 'requisition-create'],
    ['อยากเบิกของจากห้องเย็นไปครัว ทำยังไงครับ', 'requisition-create'],
    ['ยกเลิกใบเบิกยังไง', 'requisition-cancel'],
    ['กดจ่ายผิด', 'requisition-cancel'],
    ['อนุมัติใบเบิกแล้วของยังไม่เข้าครัว', 'requisition-fulfill'],
    ['รับของจาก supplier', 'stock-in'],
    ['โอนของไปหน้าร้าน', 'transfer'],
    ['นับสต๊อกยังไง', 'stock-count'],
    ['ของเน่าต้องทำไง', 'waste'],
    ['คีย์ผิดแก้ยังไง', 'adjust'],
    ['แบ่ง portion แซลม่อน', 'production'],
    ['ตั้งค่า 1 ลัง = 12 ขวด', 'unit-conversion'],
    ['เปลี่ยนหน่วยหลักจากลังเป็นขวด', 'change-base-unit'],
    ['ลืมรหัสผ่าน', 'users'],
    ['ขึ้นว่าไม่มีสิทธิ์เข้าถึง zone นี้', 'zone-access'],
    ['ใบวางบิลปลาทู', 'supplier-statement'],
    ['ของเหลือเท่าไหร่', 'stock-balance'],
    ['หาเมนูไม่เจอ', 'search-menu'],
    ['ดูแดชบอร์ดภาพรวมร้าน', 'dashboard'],
    ['ดูของใกล้หมดอายุที่ไหน', 'expiry'],
    ['วันนี้ต้องสั่งอะไรบ้าง', 'reorder'],
    ['เทียบราคาเจ้าไหนถูกสุด', 'price-compare'],
    ['ปลาเก็บได้กี่วันตั้งตรงไหน', 'order-setup'],
    ['ตั้งขั้นต่ำของครัวแยกโซนได้ไหม', 'zone-minimums'],
    ['ใส่สูตรอาหารตรงไหน', 'recipes'],
    ['นำเข้ายอดขายจากเครื่อง pos', 'sales-import'],
    ['ยกเลิกยอดขายยังไง', 'sales-cancel'],
    ['เมนูไหนกำไรดีสุด', 'menu-profit'],
    ['ของหายไปไหน ใช้เกินสูตรไหม', 'usage-variance'],
    ['สแกนบาร์โค้ดยังไง', 'scan-barcode'],
    ['ส่งสรุปเข้าไลน์', 'line-summary'],
    ['ระบบอัปเดตอะไรใหม่บ้าง', 'whats-new'],
  ])('"%s" → %s', (question, expectedId) => {
    const [best] = searchArticles(question, HELP_ARTICLES);
    expect(best?.article.id).toBe(expectedId);
  });

  it('returns nothing for unrelated questions', () => {
    expect(searchArticles('พรุ่งนี้ฝนตกไหม', HELP_ARTICLES)).toEqual([]);
  });
});

describe('HelpService', () => {
  it('answers from the guide with numbered steps and a page link', async () => {
    const service = new HelpService(makeAi());
    const result = await service.ask(
      { question: 'เบิกสินค้าทำอย่างไร' },
      kitchenStaff,
    );
    expect(result.source).toBe('guide');
    expect(result.answer).toContain('1. ');
    expect(result.answer).not.toContain('⚠️');
    expect(result.articles[0]).toMatchObject({
      id: 'requisition-create',
      path: '/requisitions/new',
      allowed: true,
    });
    expect(result.suggestions.map((s) => s.id)).not.toContain(
      'requisition-create',
    );
  });

  it('warns when the role lacks the permission for the task', async () => {
    const service = new HelpService(makeAi());
    const result = await service.ask({ articleId: 'transfer' }, kitchenStaff);
    expect(result.answer).toContain('⚠️');
    expect(result.articles[0].allowed).toBe(false);
  });

  it('offers topics when nothing matches', async () => {
    const service = new HelpService(makeAi());
    const result = await service.ask(
      { question: 'พรุ่งนี้ฝนตกไหม' },
      kitchenStaff,
    );
    expect(result.source).toBe('none');
    expect(result.suggestions.length).toBeGreaterThan(0);
    // Tasks this user can do come first.
    expect(result.suggestions[0].id).toBe('requisition-create');
  });

  it('rejects empty questions and unknown articles in Thai', async () => {
    const service = new HelpService(makeAi());
    await expect(service.ask({ question: '  ' }, kitchenStaff)).rejects.toThrow(
      'กรุณาพิมพ์คำถาม',
    );
    await expect(
      service.ask({ articleId: 'nope' }, kitchenStaff),
    ).rejects.toThrow('ไม่พบหัวข้อช่วยเหลือนี้');
  });

  it('uses the AI answer and its articles when enabled', async () => {
    const answer = jest.fn().mockResolvedValue({
      answer: '1. ไปที่ **สร้างใบเบิก**',
      articleIds: ['requisition-create'],
    });
    const service = new HelpService(makeAi({ isEnabled: () => true, answer }));
    const history = [{ role: 'user' as const, content: 'สวัสดี' }];
    const result = await service.ask(
      { question: 'ขอของจากคลัง', history },
      kitchenStaff,
    );
    expect(answer).toHaveBeenCalledWith('ขอของจากคลัง', history, kitchenStaff);
    expect(result.source).toBe('ai');
    expect(result.answer).toBe('1. ไปที่ **สร้างใบเบิก**');
    expect(result.articles[0].id).toBe('requisition-create');
  });

  it('falls back to the guide when the AI call fails', async () => {
    const answer = jest.fn().mockRejectedValue(new Error('network'));
    const service = new HelpService(makeAi({ isEnabled: () => true, answer }));
    const result = await service.ask(
      { question: 'เบิกสินค้าทำอย่างไร' },
      kitchenStaff,
    );
    expect(result.source).toBe('guide');
    expect(result.articles[0].id).toBe('requisition-create');
  });

  it('skips the AI when the user is over the rate limit', async () => {
    const answer = jest.fn();
    const service = new HelpService(
      makeAi({ isEnabled: () => true, tryConsume: () => false, answer }),
    );
    const result = await service.ask({ question: 'รับของ' }, kitchenStaff);
    expect(answer).not.toHaveBeenCalled();
    expect(result.source).toBe('guide');
  });
});
