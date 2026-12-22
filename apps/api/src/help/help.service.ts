import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { RequestUser } from '../common/types/authenticated-request';
import type { HelpArticle } from './help-article.types';
import { HELP_ARTICLES, POPULAR_ARTICLE_IDS } from './help-articles';
import { HelpAiService } from './help-ai.service';
import { searchArticles } from './help-search.util';
import type { AskHelpDto } from './dto/ask-help.dto';

export interface HelpArticleLink {
  id: string;
  title: string;
  menu?: string;
  path?: string;
  /** Whether this user's role can do the task (UX hint; the API guards still decide). */
  allowed: boolean;
}

export interface HelpSuggestion {
  id: string;
  title: string;
}

export interface HelpAnswer {
  answer: string;
  /** ai = written by Claude, guide = the matched article, none = nothing matched. */
  source: 'ai' | 'guide' | 'none';
  articles: HelpArticleLink[];
  suggestions: HelpSuggestion[];
}

const ARTICLES_BY_ID = new Map(
  HELP_ARTICLES.map((article) => [article.id, article]),
);

const NO_PERMISSION_NOTE =
  '⚠️ บทบาทของคุณยังไม่มีสิทธิ์ทำขั้นตอนนี้ ถ้าต้องใช้ ให้แจ้งเจ้าของร้านหรือผู้จัดการเพื่อขอสิทธิ์';

const NOT_FOUND_ANSWER =
  'ขอโทษค่ะ ยังหาวิธีที่ตรงกับคำถามนี้ไม่เจอ ลองพิมพ์ชื่องานสั้น ๆ เช่น "เบิกสินค้า" "รับของ" "โอนสินค้า" "ของเสีย" หรือเลือกหัวข้อด้านล่าง ถ้ายังไม่เจอ ให้สอบถามเจ้าของร้านหรือผู้จัดการ';

@Injectable()
export class HelpService {
  private readonly logger = new Logger(HelpService.name);

  constructor(private readonly helpAi: HelpAiService) {}

  canDo(article: HelpArticle, user: RequestUser): boolean {
    if (user.isSuperScope || !article.permissions?.length) {
      return true;
    }
    return article.permissions.some((code) => user.permissions.includes(code));
  }

  /** Starter chips: popular tasks this user can do first, then the rest. */
  getTopics(user: RequestUser): HelpSuggestion[] {
    const popular = POPULAR_ARTICLE_IDS.map((id) =>
      ARTICLES_BY_ID.get(id),
    ).filter((article): article is HelpArticle => Boolean(article));
    const sorted = [
      ...popular.filter((article) => this.canDo(article, user)),
      ...popular.filter((article) => !this.canDo(article, user)),
    ];
    return sorted.slice(0, 6).map(toSuggestion);
  }

  async ask(dto: AskHelpDto, user: RequestUser): Promise<HelpAnswer> {
    if (dto.articleId) {
      const article = ARTICLES_BY_ID.get(dto.articleId);
      if (!article) {
        throw new BadRequestException('ไม่พบหัวข้อช่วยเหลือนี้');
      }
      return this.guideAnswer(article, [], user);
    }

    const question = dto.question?.trim();
    if (!question) {
      throw new BadRequestException('กรุณาพิมพ์คำถาม');
    }
    const matches = searchArticles(question, HELP_ARTICLES).map(
      (entry) => entry.article,
    );

    if (this.helpAi.isEnabled() && this.helpAi.tryConsume(user.id)) {
      try {
        const result = await this.helpAi.answer(
          question,
          dto.history ?? [],
          user,
        );
        const used = result.articleIds
          .map((id) => ARTICLES_BY_ID.get(id))
          .filter((article): article is HelpArticle => Boolean(article));
        const linked = used.length > 0 ? used : matches.slice(0, 1);
        return {
          answer: result.answer,
          source: 'ai',
          articles: linked
            .slice(0, 3)
            .map((article) => this.toLink(article, user)),
          suggestions: this.suggestionsFor(linked, user),
        };
      } catch (error) {
        this.logger.warn(
          `Help AI failed, using guide answer: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (matches.length === 0) {
      return {
        answer: NOT_FOUND_ANSWER,
        source: 'none',
        articles: [],
        suggestions: this.getTopics(user),
      };
    }
    return this.guideAnswer(matches[0], matches.slice(1), user);
  }

  private guideAnswer(
    article: HelpArticle,
    otherMatches: HelpArticle[],
    user: RequestUser,
  ): HelpAnswer {
    return {
      answer: this.formatArticle(article, user),
      source: 'guide',
      articles: [this.toLink(article, user)],
      suggestions: this.suggestionsFor([article, ...otherMatches], user),
    };
  }

  formatArticle(article: HelpArticle, user: RequestUser): string {
    const lines = [`**${article.title}**`];
    if (article.menu) {
      lines.push(`เมนู: ${article.menu}`);
    }
    lines.push('');
    article.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
    if (article.notes?.length) {
      lines.push('', '**ข้อควรรู้**');
      article.notes.forEach((note) => lines.push(`- ${note}`));
    }
    if (!this.canDo(article, user)) {
      lines.push('', NO_PERMISSION_NOTE);
    }
    return lines.join('\n');
  }

  /** Other matches and related articles, excluding the ones already answered. */
  private suggestionsFor(
    answered: HelpArticle[],
    user: RequestUser,
  ): HelpSuggestion[] {
    const shown = new Set([answered[0]?.id]);
    const candidates = [
      ...answered.slice(1),
      ...answered
        .flatMap((article) => article.related ?? [])
        .map((id) => ARTICLES_BY_ID.get(id)),
    ].filter((article): article is HelpArticle => Boolean(article));
    const result: HelpSuggestion[] = [];
    for (const article of candidates) {
      if (shown.has(article.id)) {
        continue;
      }
      shown.add(article.id);
      result.push(toSuggestion(article));
    }
    if (result.length > 0) {
      return result.slice(0, 4);
    }
    return this.getTopics(user)
      .filter((topic) => !shown.has(topic.id))
      .slice(0, 4);
  }

  private toLink(article: HelpArticle, user: RequestUser): HelpArticleLink {
    return {
      id: article.id,
      title: article.title,
      menu: article.menu,
      path: article.path,
      allowed: this.canDo(article, user),
    };
  }
}

function toSuggestion(article: HelpArticle): HelpSuggestion {
  return { id: article.id, title: article.title };
}
