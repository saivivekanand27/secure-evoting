import { faqData } from './faqData.js';
import type { AssistantAnswer, IAssistantProvider } from './assistantProvider.js';

const normalize = (value: string): string =>
  value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

const words = (value: string): string[] =>
  normalize(value).split(' ').filter((word) => word.length > 1);

function scoreQuestion(message: string, candidate: string): number {
  const normalizedMessage = normalize(message);
  const normalizedCandidate = normalize(candidate);
  if (!normalizedMessage || !normalizedCandidate) return 0;
  if (normalizedMessage === normalizedCandidate) return 100;
  if (normalizedMessage.includes(normalizedCandidate) || normalizedCandidate.includes(normalizedMessage)) return 8;

  const messageWords = new Set(words(normalizedMessage));
  const candidateWords = words(normalizedCandidate);
  const shared = candidateWords.filter((word) => messageWords.has(word)).length;
  if (shared === 0) return 0;

  return shared / Math.max(candidateWords.length, messageWords.size);
}

export class LocalFaqProvider implements IAssistantProvider {
  readonly name = 'local-faq' as const;

  async answer(message: string): Promise<AssistantAnswer> {
    const ranked = faqData
      .map((entry) => ({
        entry,
        score: Math.max(...entry.exampleQuestions.map((question) => scoreQuestion(message, question))),
      }))
      .sort((left, right) => right.score - left.score);
    const best = ranked[0];
    const matched = best && best.score >= 0.3;

    if (!matched) {
      const topics = [...new Set(faqData.map((entry) => entry.topic))];
      return {
        reply: `I can help with: ${topics.join(', ')}. Try asking a specific question about one of these topics.`,
        suggestions: topics.slice(0, 3).map((topic) => `Tell me about ${topic.toLowerCase()}`),
      };
    }

    return {
      reply: best.entry.answer,
      suggestions: best.entry.exampleQuestions.slice(0, 3),
    };
  }
}
