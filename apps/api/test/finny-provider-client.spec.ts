/**
 * The SDK client Finny builds. `callOpenAI` used to be stubbed in the failover
 * tests, so the client cache and the request body were never exercised: this
 * file mocks the `openai` module instead and checks what would go on the wire.
 */

jest.mock('openai', () => ({ __esModule: true, default: jest.fn() }));

import { AiService } from '@application/ai/ai.service';
import OpenAI from 'openai';

const messages = [{ role: 'user', content: 'hola' }];

const buildService = () =>
  new AiService(
    { warn: jest.fn(), error: jest.fn(), log: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
  );

describe('AiService — provider client', () => {
  const create = jest.fn();

  beforeEach(() => {
    create.mockReset().mockResolvedValue({
      choices: [{ message: { content: 'ok' } }],
    });
    (OpenAI as unknown as jest.Mock)
      .mockReset()
      .mockImplementation((options: unknown) => ({
        options,
        chat: { completions: { create } },
      }));
  });

  const call = (service: AiService, baseUrl: string, model: string) =>
    (service as any).callOpenAI(messages, 'sk-same', baseUrl, model);

  it('keeps one client per endpoint for the same key value', async () => {
    const service = buildService();

    await call(service, 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini');
    await call(service, 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini');
    await call(service, 'https://api.groq.com/openai/v1', 'llama-3.1-8b');

    // Same endpoint reuses its client; a different endpoint gets its own.
    expect(OpenAI).toHaveBeenCalledTimes(2);
    expect(OpenAI).toHaveBeenNthCalledWith(1, {
      apiKey: 'sk-same',
      baseURL: 'https://openrouter.ai/api/v1',
    });
    expect(OpenAI).toHaveBeenNthCalledWith(2, {
      apiKey: 'sk-same',
      baseURL: 'https://api.groq.com/openai/v1',
    });
    expect(create).toHaveBeenNthCalledWith(3, {
      model: 'llama-3.1-8b',
      messages,
    });
  });

  it('sends no sampling temperature, which some selectable models reject', async () => {
    const service = buildService();

    await call(service, 'https://api.openai.com/v1', 'gpt-6.2-sol');

    expect(create).toHaveBeenCalledWith({
      model: 'gpt-6.2-sol',
      messages,
    });
    expect(create.mock.calls[0][0]).not.toHaveProperty('temperature');
  });
});
