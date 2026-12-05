import type { PersonalityTest } from '../api-client';
import { QUESTIONS, SCALE } from './index';

export function personalityTest(): PersonalityTest {
  return {
    name: 'Big Five personality (20 questions, about 3 minutes)',
    intro: 'Describe yourself as you generally are now, not as you wish to be. Each line starts with "I...". Rate how accurately it describes you.',
    scale: [...SCALE],
    questions: QUESTIONS.map((q) => ({ id: q.id, text: q.text })),
    imports: [
      { label: 'Big Five test (bigfive-test.com, free, open source)', url: 'https://bigfive-test.com', kind: 'bigfive' },
      { label: 'Truity Big Five test', url: 'https://www.truity.com/test/big-five-personality-test', kind: 'bigfive' },
      { label: '16Personalities (MBTI-style type, e.g. ENFP-T)', url: 'https://www.16personalities.com/free-personality-test', kind: 'mbti' },
    ],
  };
}
