import { faqData } from './faqData.js';

export interface DialogflowIntentResource {
  displayName: string;
  trainingPhrases: Array<{
    type: 'EXAMPLE';
    parts: Array<{ text: string }>;
  }>;
  messages: Array<{
    text: { text: string[] };
  }>;
}

export function createDialogflowIntentResources(): DialogflowIntentResource[] {
  return faqData.map((entry) => ({
    displayName: `faq-${entry.id}`,
    trainingPhrases: entry.exampleQuestions.map((question) => ({
      type: 'EXAMPLE',
      parts: [{ text: question }],
    })),
    messages: [{ text: { text: [entry.answer] } }],
  }));
}
