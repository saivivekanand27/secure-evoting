export type AssistantProviderName = 'local-faq' | 'dialogflow';

export interface AssistantResponse {
  reply: string;
  suggestions: string[];
  provider: AssistantProviderName;
}

interface ApiResponse {
  success: boolean;
  data?: AssistantResponse;
  error?: { message?: string };
}

export async function sendAssistantMessage(
  message: string,
  sessionId: string,
): Promise<AssistantResponse> {
  const response = await fetch('/api/assistant/message', {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sessionId }),
  });

  const payload = await response.json() as ApiResponse;
  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(payload.error?.message ?? 'The help assistant is temporarily unavailable.');
  }
  return payload.data;
}
