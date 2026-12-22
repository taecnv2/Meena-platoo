import type { HelpArticle } from './help-article.types';

/** Question words that say nothing about the topic ("ทำอย่างไร", "ครับ", ...). */
const FILLER_WORDS = [
  'ทำอย่างไร',
  'ทำยังไง',
  'ทำไง',
  'ยังไง',
  'อย่างไร',
  'ได้ไหม',
  'ได้มั้ย',
  'ได้อย่างไร',
  'ไหม',
  'มั้ย',
  'ครับ',
  'ค่ะ',
  'คะ',
  'นะ',
  'หน่อย',
  'วิธี',
  'how to',
  'how do i',
];

/** Lowercase, drop fillers, spaces and punctuation -- Thai has no word spaces anyway. */
export function normalizeText(text: string): string {
  let result = text.toLowerCase();
  for (const filler of FILLER_WORDS) {
    result = result.split(filler).join(' ');
  }
  return result.replace(/[\s"'`“”‘’?!.,:;()[\]{}/\\|_\-–—…]+/g, '');
}

function bigrams(text: string): Set<string> {
  const grams = new Set<string>();
  for (let index = 0; index < text.length - 1; index += 1) {
    grams.add(text.slice(index, index + 2));
  }
  return grams;
}

/** Share of the question's character bigrams that also appear in the article text. */
function bigramCoverage(query: string, target: string): number {
  const queryGrams = bigrams(query);
  if (queryGrams.size === 0) {
    return 0;
  }
  const targetGrams = bigrams(target);
  let shared = 0;
  for (const gram of queryGrams) {
    if (targetGrams.has(gram)) {
      shared += 1;
    }
  }
  return shared / queryGrams.size;
}

export function scoreArticle(
  normalizedQuery: string,
  article: HelpArticle,
): number {
  if (!normalizedQuery) {
    return 0;
  }
  const phrases = [article.title, ...article.keywords].map(normalizeText);
  let score = 0;
  for (const phrase of phrases) {
    if (phrase.length < 2) {
      continue;
    }
    if (normalizedQuery.includes(phrase)) {
      // Longer, more specific phrases ("ยกเลิกใบเบิก") outweigh short ones ("เบิก").
      score += 4 + phrase.length;
    } else if (
      normalizedQuery.length >= 3 &&
      phrase.includes(normalizedQuery)
    ) {
      score += 2 + normalizedQuery.length;
    }
  }
  score += bigramCoverage(normalizedQuery, phrases.join('|')) * 6;
  return score;
}

/** Below this, a match is likely noise from a shared syllable. */
export const MIN_MATCH_SCORE = 6;

export interface ScoredArticle {
  article: HelpArticle;
  score: number;
}

export function searchArticles(
  question: string,
  articles: HelpArticle[],
  limit = 3,
): ScoredArticle[] {
  const normalizedQuery = normalizeText(question);
  return articles
    .map((article) => ({
      article,
      score: scoreArticle(normalizedQuery, article),
    }))
    .filter((entry) => entry.score >= MIN_MATCH_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
