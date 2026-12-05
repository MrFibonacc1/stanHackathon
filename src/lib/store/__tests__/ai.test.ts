// The AI module is optional: without a key it reports disabled and returns null instead of throwing.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aiEnabled, generateText } from '../../ai';

let saved: string | undefined;
beforeEach(() => { saved = process.env.ANTHROPIC_API_KEY; });
afterEach(() => {
  if (saved === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = saved;
});

describe('ai without a key', () => {
  it('is disabled and generateText resolves to null', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect(aiEnabled()).toBe(false);
    await expect(generateText({ system: 's', prompt: 'p' })).resolves.toBeNull();
    await expect(generateText({ system: 's', prompt: 'p', maxTokens: 50, history: [{ role: 'user', content: 'hi' }] })).resolves.toBeNull();
  });

  it('treats a blank key as no key', async () => {
    process.env.ANTHROPIC_API_KEY = '   ';
    expect(aiEnabled()).toBe(false);
    await expect(generateText({ system: 's', prompt: 'p' })).resolves.toBeNull();
  });

  it('reports enabled when a key is present', () => {
    process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
    expect(aiEnabled()).toBe(true);
  });
});
