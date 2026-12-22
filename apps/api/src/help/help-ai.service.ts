import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/configuration';
import type { RequestUser } from '../common/types/authenticated-request';
import type { HelpArticle } from './help-article.types';
import { HELP_ARTICLES } from './help-articles';

export interface HelpAiTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface HelpAiResult {
  answer: string;
  articleIds: string[];
}

const INSTRUCTIONS = `You are the help assistant inside "Meena Inventory", the stock system of the Thai restaurant มีนาปลาทู (Meena Platoo). Restaurant staff ask how to do things in the system.

Rules:
- Answer only from the GUIDE below. Never invent menus, buttons, fields or business rules. If the guide does not cover the question, say so briefly and suggest asking the owner or manager.
- Reply in Thai, short and friendly; staff often read on a phone. Give numbered steps ("1. ...") using the exact menu and button names from the guide, wrapped in **bold**. Add at most two short tips as "- " lines when they matter.
- Formatting allowed: **bold**, numbered lines, "- " bullet lines, blank lines. No headings, tables, links or code blocks.
- The asker's role and permission codes come with each question. If the task needs a permission they lack (see "Permissions" in the guide; isSuperScope means every permission), say they do not have the right yet and should ask the owner or manager.
- You cannot see or change the restaurant's data. For questions about actual stock numbers or a specific document, explain which page shows it.
- Politely decline questions unrelated to using this system.
- In articleIds return the ids of the guide sections your answer is based on, most relevant first, at most 3. Return an empty list if none apply.`;

const PRINCIPLES = `General principles:
- Every stock in/out/move is recorded in ประวัติการเคลื่อนไหว and history cannot be edited; fix mistakes with ปรับปรุงสต๊อก and a reason.
- Stock never goes negative; the system refuses if the zone does not have enough.
- Stock is kept per Zone; restaurant total = sum of all zones. Zones: คลังสินค้า (WAREHOUSE, always receives), ห้องเย็น (Cold Room, receives from suppliers), ครัว (Kitchen) and หน้าร้าน (Front of House) get stock only via ใบเบิก or โอนสินค้า.
- Flow: Supplier → รับสินค้า → คลังสินค้า/ห้องเย็น → ใบเบิก/โอน → ครัว/หน้าร้าน → out (use, sale, waste).
- Quantities can be keyed in pack units (ลัง, แผง ...) if the ingredient has that pack unit; stock is stored in the base unit.
- Default roles: เจ้าของกิจการ (everything), ผู้จัดการร้าน, ผู้จัดการสต๊อก, พนักงานครัว, พนักงานหน้าร้าน, ผู้เยี่ยมชม (read only).
- A user needs both the permission and access to the related Zone.`;

function articleToGuideText(article: HelpArticle): string {
  const lines = [`### [${article.id}] ${article.title}`];
  if (article.menu) {
    lines.push(`Menu: ${article.menu}`);
  }
  lines.push(...article.steps.map((step, index) => `${index + 1}. ${step}`));
  for (const note of article.notes ?? []) {
    lines.push(`- ${note}`);
  }
  if (article.permissions?.length) {
    lines.push(`Permissions (any of): ${article.permissions.join(', ')}`);
  }
  return lines.join('\n');
}

/** Frozen per process, so the prompt cache prefix stays byte-identical. */
const GUIDE_TEXT = `${INSTRUCTIONS}\n\n${PRINCIPLES}\n\nGUIDE:\n\n${HELP_ARTICLES.map(articleToGuideText).join('\n\n')}`;

const ARTICLE_IDS = HELP_ARTICLES.map((article) => article.id);

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    articleIds: { type: 'array', items: { type: 'string', enum: ARTICLE_IDS } },
  },
  required: ['answer', 'articleIds'],
  additionalProperties: false,
};

/** Calls per user per window; beyond it the chat falls back to guide answers. */
const RATE_LIMIT = { max: 20, windowMs: 10 * 60 * 1000 };

/**
 * Optional Claude-backed answers for the help chat. Enabled only when
 * ANTHROPIC_API_KEY is set; every failure is thrown to HelpService, which
 * falls back to the keyword-matched guide answer.
 */
@Injectable()
export class HelpAiService {
  private readonly logger = new Logger(HelpAiService.name);
  private readonly client: Anthropic | null;
  private readonly model: string;
  private readonly callsByUser = new Map<string, number[]>();

  constructor(configService: ConfigService<AppConfig, true>) {
    const help = configService.get('help', { infer: true });
    this.model = help.aiModel;
    this.client = help.anthropicApiKey
      ? new Anthropic({
          apiKey: help.anthropicApiKey,
          timeout: 45_000,
          maxRetries: 1,
        })
      : null;
  }

  isEnabled(): boolean {
    return this.client !== null;
  }

  /** Records a call and returns false once the user is over the limit. */
  tryConsume(userId: string, now = Date.now()): boolean {
    const recent = (this.callsByUser.get(userId) ?? []).filter(
      (time) => now - time < RATE_LIMIT.windowMs,
    );
    if (recent.length >= RATE_LIMIT.max) {
      this.callsByUser.set(userId, recent);
      return false;
    }
    recent.push(now);
    this.callsByUser.set(userId, recent);
    return true;
  }

  async answer(
    question: string,
    history: HelpAiTurn[],
    user: RequestUser,
  ): Promise<HelpAiResult> {
    if (!this.client) {
      throw new Error('Help AI is not configured');
    }
    const askerContext = [
      `Asker role: ${user.roleName}`,
      user.isSuperScope
        ? 'Permissions: isSuperScope (all permissions, all zones)'
        : `Permissions: ${user.permissions.join(', ') || '(none)'}`,
    ].join('\n');

    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...history.map((turn) => ({ role: turn.role, content: turn.content })),
      { role: 'user', content: `${askerContext}\n\nQuestion: ${question}` },
    ];
    // The API requires the first message to be from the user.
    while (messages.length > 1 && messages[0].role !== 'user') {
      messages.shift();
    }

    const response = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
      },
      system: [
        {
          type: 'text',
          text: GUIDE_TEXT,
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages,
    });

    if (response.stop_reason === 'refusal') {
      throw new Error(
        `Help AI refused (${response.stop_details?.category ?? 'unknown'})`,
      );
    }
    if (response.stop_reason === 'max_tokens') {
      throw new Error('Help AI answer was cut off');
    }
    const text = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('');
    const parsed = JSON.parse(text) as Partial<HelpAiResult>;
    if (typeof parsed.answer !== 'string' || !parsed.answer.trim()) {
      throw new Error('Help AI returned an empty answer');
    }
    this.logger.debug(
      `help ai: in=${response.usage.input_tokens} cached=${response.usage.cache_read_input_tokens ?? 0} out=${response.usage.output_tokens}`,
    );
    return {
      answer: parsed.answer.trim(),
      articleIds: Array.isArray(parsed.articleIds)
        ? parsed.articleIds.filter((id) => ARTICLE_IDS.includes(id))
        : [],
    };
  }
}
