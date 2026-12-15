export type AssistantProviderName = 'local-faq' | 'dialogflow';

export interface AssistantAnswer {
  reply: string;
  suggestions: string[];
}

export interface IAssistantProvider {
  readonly name: AssistantProviderName;
  answer(message: string, sessionId?: string): Promise<AssistantAnswer>;
}

export interface AssistantResponse extends AssistantAnswer {
  provider: AssistantProviderName;
}

export interface IAssistantService {
  respond(message: string, sessionId?: string): Promise<AssistantResponse>;
}
