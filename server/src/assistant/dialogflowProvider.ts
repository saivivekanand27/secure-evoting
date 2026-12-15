import { randomUUID } from 'node:crypto';
import type { AssistantAnswer, IAssistantProvider } from './assistantProvider.js';

export interface DialogflowIntentClient {
  detectIntent(message: string, sessionId: string): Promise<string | null>;
}

export type DialogflowClientFactory = () => Promise<DialogflowIntentClient>;

async function createGoogleDialogflowClient(
  projectId: string,
  clientEmail: string,
  privateKey: string,
  languageCode: string,
): Promise<DialogflowIntentClient> {
  const { SessionsClient } = await import('@google-cloud/dialogflow');
  const client = new SessionsClient({
    projectId,
    credentials: {
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    },
  });

  return {
    detectIntent: async (message, sessionId) => {
      const session = client.projectAgentSessionPath(projectId, sessionId);
      const responses = await client.detectIntent({
        session,
        queryInput: {
          text: { text: message, languageCode },
        },
      }, {});
      const response = responses[0];
      return response.queryResult?.fulfillmentText ?? null;
    },
  };
}

export class DialogflowProvider implements IAssistantProvider {
  readonly name = 'dialogflow' as const;
  private clientPromise: Promise<DialogflowIntentClient> | undefined;

  constructor(
    private readonly projectId: string,
    private readonly clientEmail: string,
    private readonly privateKey: string,
    private readonly languageCode: string,
    private readonly clientFactory: DialogflowClientFactory = () =>
      createGoogleDialogflowClient(projectId, clientEmail, privateKey, languageCode),
  ) {}

  async answer(message: string, sessionId?: string): Promise<AssistantAnswer> {
    const client = await (this.clientPromise ??= this.clientFactory());
    const reply = await client.detectIntent(message, sessionId ?? randomUUID());
    if (!reply?.trim()) throw new Error('Dialogflow returned no answer');
    return { reply: reply.trim(), suggestions: [] };
  }
}
