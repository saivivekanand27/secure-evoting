import type { IAssistantProvider, IAssistantService, AssistantResponse } from './assistantProvider.js';
import { DialogflowProvider } from './dialogflowProvider.js';
import { LocalFaqProvider } from './localFaqProvider.js';
import { env } from '../config/env.js';

const redactions: Array<[RegExp, string]> = [
  [/\b[a-f0-9]{64}\b/gi, '[redacted receipt reference]'],
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted email]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[redacted token]'],
  [/\b(?:bearer|access[_ -]?token|token)\s*[:=]?\s*[A-Za-z0-9._~+/-]{8,}=?/gi, '[redacted token]'],
  [/\b[A-Za-z0-9_-]{32,}={0,2}\b/g, '[redacted token]'],
  [/(?<!\d)\d{6}(?!\d)/g, '[redacted code]'],
];

export interface RedactedMessage {
  message: string;
  changed: boolean;
}

export function redactAssistantMessage(message: string): RedactedMessage {
  let redacted = message;
  for (const [pattern, replacement] of redactions) {
    redacted = redacted.replace(pattern, replacement);
  }
  return { message: redacted, changed: redacted !== message };
}

export class AssistantService implements IAssistantService {
  constructor(
    private readonly primaryProvider: IAssistantProvider,
    private readonly localProvider: IAssistantProvider,
  ) {}

  async respond(message: string, sessionId?: string): Promise<AssistantResponse> {
    const safeInput = redactAssistantMessage(message);
    let response: AssistantResponse;

    try {
      const answer = await this.primaryProvider.answer(safeInput.message, sessionId);
      response = { ...answer, provider: this.primaryProvider.name };
    } catch {
      const answer = await this.localProvider.answer(safeInput.message);
      response = { ...answer, provider: this.localProvider.name };
    }

    if (safeInput.changed) {
      response.reply = `I removed sensitive-looking text. Please do not paste receipt references, tokens, OTPs, email addresses, or personal details.\n\n${response.reply}`;
    }
    return response;
  }
}

export function createAssistantService(): IAssistantService {
  const localProvider = new LocalFaqProvider();
  const primaryProvider: IAssistantProvider = env.ASSISTANT_PROVIDER === 'dialogflow'
    ? new DialogflowProvider(
        env.DIALOGFLOW_PROJECT_ID!,
        env.DIALOGFLOW_CLIENT_EMAIL!,
        env.DIALOGFLOW_PRIVATE_KEY!,
        env.DIALOGFLOW_LANGUAGE_CODE,
      )
    : localProvider;

  return new AssistantService(primaryProvider, localProvider);
}
