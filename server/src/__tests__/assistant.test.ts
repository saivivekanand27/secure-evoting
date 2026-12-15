import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { faqData } from '../assistant/faqData.js';
import { LocalFaqProvider } from '../assistant/localFaqProvider.js';
import { DialogflowProvider } from '../assistant/dialogflowProvider.js';
import { AssistantService, redactAssistantMessage } from '../assistant/assistantService.js';
import { createDialogflowIntentResources } from '../assistant/dialogflowExport.js';
import type { IAssistantService } from '../assistant/assistantProvider.js';
import { createAssistantRouter } from '../routes/assistant.routes.js';
import { createApp } from '../app.js';
import { logger } from '../config/logger.js';
import { generateToken } from '../services/auth.service.js';
import fs from 'node:fs';
import path from 'node:path';

const faqCases = faqData.flatMap((entry) =>
  entry.exampleQuestions.map((question) => ({ id: entry.id, question, expected: entry.answer })),
);

describe('help assistant', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(faqCases)('answers the example question for $id', async ({ question, expected }) => {
    const answer = await new LocalFaqProvider().answer(question);
    expect(answer.reply).toBe(expected);
    expect(answer.suggestions.length).toBeGreaterThan(0);
  });

  it('lists supported topics when no FAQ intent matches', async () => {
    const answer = await new LocalFaqProvider().answer('Tell me about quantum embroidery');
    expect(answer.reply).toContain('Registration and login');
    expect(answer.reply).toContain('Published results');
    expect(answer.suggestions).toHaveLength(3);
  });

  it('redacts references, token-shaped values, email addresses, and six-digit codes', () => {
    const receiptReference = 'a'.repeat(64);
    const redacted = redactAssistantMessage(
      `ref ${receiptReference}, email voter@example.test, token=eyJabcdefghijk.abcdefghijk.abcdefghijk, code 123456`,
    );
    expect(redacted.changed).toBe(true);
    expect(redacted.message).not.toContain(receiptReference);
    expect(redacted.message).not.toContain('voter@example.test');
    expect(redacted.message).not.toContain('eyJabcdefghijk.abcdefghijk.abcdefghijk');
    expect(redacted.message).not.toContain('123456');
    expect(redacted.message).toContain('[redacted receipt reference]');
    expect(redacted.message).toContain('[redacted email]');
    expect(redacted.message).toContain('[redacted code]');
  });

  it('passes only redacted text to the provider and tells the user about redaction', async () => {
    const provider = new LocalFaqProvider();
    const answerSpy = vi.spyOn(provider, 'answer');
    const service = new AssistantService(provider, provider);
    const receiptReference = 'b'.repeat(64);
    const result = await service.respond(`How do I verify ${receiptReference}?`);

    expect(answerSpy).toHaveBeenCalledWith(
      'How do I verify [redacted receipt reference]?',
      undefined,
    );
    expect(result.reply).toContain('I removed sensitive-looking text');
    expect(result.reply).toContain('Please do not paste receipt references');
  });

  it('falls back to the local FAQ when Dialogflow throws', async () => {
    const dialogflow = new DialogflowProvider(
      'test-project',
      'assistant@example.test',
      'private-key',
      'en',
      async () => ({ detectIntent: async () => { throw new Error('provider failure'); } }),
    );
    const local = new LocalFaqProvider();
    const result = await new AssistantService(dialogflow, local).respond('How do I register?');
    expect(result.provider).toBe('local-faq');
    expect(result.reply).toBe(faqData.find((entry) => entry.id === 'register-account')?.answer);
  });

  it('exports FAQ entries as Dialogflow ES intent resources', () => {
    const intents = createDialogflowIntentResources();
    expect(intents).toHaveLength(faqData.length);
    expect(intents.length).toBeGreaterThanOrEqual(25);
    expect(intents[0].displayName).toBe('faq-register-account');
    expect(intents[0].trainingPhrases).toContainEqual({
      type: 'EXAMPLE',
      parts: [{ text: 'How do I register?' }],
    });
    expect(intents[0].messages).toEqual([{ text: { text: [faqData[0].answer] } }]);
  });

  it('keeps assistant imports isolated from identity, session, risk, and ballot modules', () => {
    const assistantDirectory = path.resolve(process.cwd(), 'src/assistant');
    const assistantFiles = fs.readdirSync(assistantDirectory)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => path.join(assistantDirectory, name));
    assistantFiles.push(path.resolve(process.cwd(), 'src/routes/assistant.routes.ts'));
    const forbiddenImport = /from\s+['"][^'"]*(?:voter|session|AuthGrant|participation|risk|security[-.]?event|ballot)[^'"]*['"]/i;

    for (const file of assistantFiles) {
      const source = fs.readFileSync(file, 'utf8');
      expect(source, path.basename(file)).not.toMatch(forbiddenImport);
      expect(source, path.basename(file)).not.toMatch(/req\.(?:ip|user|cookies)|logger|console\./);
    }

    const config = fs.readFileSync(path.resolve(process.cwd(), '.eslintrc.cjs'), 'utf8');
    for (const forbidden of [
      "'src/assistant/**/*.ts'",
      "'src/routes/assistant.routes.ts'",
      "'**/*AuthGrant*'",
      "'**/*participation*'",
      "'**/*risk*'",
      "'**/*security-event*'",
      "'**/*session*'",
      "'**/*ballot*'",
    ]) {
      expect(config).toContain(forbidden);
    }
  });

  it('mounts the assistant endpoint before cookie parsing, request logging, CSRF, and auth routes', () => {
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/app.ts'), 'utf8');
    const route = appSource.indexOf("app.use('/api/assistant'");
    expect(route).toBeGreaterThanOrEqual(0);
    for (const middleware of ['app.use(cookieParser())', 'app.use(httpLogger)', 'app.use(csrfCheck)', 'app.use(routes)']) {
      expect(route).toBeLessThan(appSource.indexOf(middleware));
    }
  });

  it('ignores a valid session cookie, sets no-store, and emits no request data to logger output', async () => {
    const secretReference = 'c'.repeat(64);
    const tokenLookingValue = 'eyJabcdefghijk.abcdefghijk.abcdefghijk';
    const sensitiveMessage = `Please verify ${secretReference} for voter@example.test; OTP 654321; token=${tokenLookingValue}`;
    const localProvider = new LocalFaqProvider();
    const answerSpy = vi.spyOn(localProvider, 'answer');
    const service: IAssistantService = new AssistantService(localProvider, localProvider);
    const info = vi.spyOn(logger, 'info');
    const warn = vi.spyOn(logger, 'warn');
    const error = vi.spyOn(logger, 'error');

    const response = await request(createApp({ assistantService: service, blockchainLedger: null }))
      .post('/api/assistant/message')
      .set('Cookie', `token=${generateToken('assistant-test-voter', 'VOTER')}`)
      .set('X-Forwarded-For', '198.51.100.121')
      .send({ message: sensitiveMessage, sessionId: '79f7f490-b2ea-42f3-841c-9a8bdfb8d07d' });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(answerSpy).toHaveBeenCalledWith(
      'Please verify [redacted receipt reference] for [redacted email]; OTP [redacted code]; token=[redacted token]',
      '79f7f490-b2ea-42f3-841c-9a8bdfb8d07d',
    );
    const logged = JSON.stringify([info.mock.calls, warn.mock.calls, error.mock.calls]);
    expect(logged).not.toContain(secretReference);
    expect(logged).not.toContain('voter@example.test');
    expect(logged).not.toContain('198.51.100.121');
    expect(logged).not.toContain('654321');
    expect(logged).not.toContain(tokenLookingValue);
  });

  it('rejects unknown fields and empty or oversized messages', async () => {
    const service: IAssistantService = {
      respond: vi.fn(async () => ({ reply: 'answer', suggestions: [], provider: 'local-faq' as const })),
    };
    const app = createApp({ assistantService: service, blockchainLedger: null });
    const extraField = await request(app).post('/api/assistant/message').send({ message: 'Help', voterId: 'not-allowed' });
    const empty = await request(app).post('/api/assistant/message').send({ message: '  ' });
    const oversized = await request(app).post('/api/assistant/message').send({ message: 'x'.repeat(501) });

    expect(extraField.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(service.respond).not.toHaveBeenCalled();
  });

  it('rate limits requests using the in-memory per-IP store', async () => {
    const service: IAssistantService = {
      respond: vi.fn(async () => ({ reply: 'answer', suggestions: [], provider: 'local-faq' as const })),
    };
    const app = express().use('/api/assistant', createAssistantRouter(service, { windowMs: 60_000, max: 2 }));
    const body = { message: 'How do I register?' };

    expect((await request(app).post('/api/assistant/message').send(body)).status).toBe(200);
    expect((await request(app).post('/api/assistant/message').send(body)).status).toBe(200);
    const limited = await request(app).post('/api/assistant/message').send(body);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
