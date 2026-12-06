import { describe, expect, it } from 'vitest';
import { personalAnimal } from '..';

describe('personal animal', () => {
  it('is stable for the same person and follows their role', () => {
    const a = personalAnimal({ id: 'li:someone', position: 'Senior Software Engineer' });
    expect(a).toEqual(personalAnimal({ id: 'li:someone', position: 'Senior Software Engineer' }));
    expect(a.species).toBe('fox');
    expect(['strong', 'tall']).toContain(a.build);
    expect(a.why).toBe('Builds things: Senior Software Engineer');
    expect(personalAnimal({ id: 'x', position: 'Product Designer' }).species).toBe('octopus');
    expect(personalAnimal({ id: 'x', position: 'Co-Founder & CEO' }).species).toBe('lion');
    expect(personalAnimal({ id: 'x', position: 'Recruiter' }).species).toBe('dolphin');
    expect(personalAnimal({ id: 'x', position: 'Software Engineering Intern' })).toMatchObject({ species: 'fox', build: 'small' });
    expect(personalAnimal({ id: 'x', position: 'Student' })).toMatchObject({ species: 'rabbit', build: 'small' });
  });

  it('gives people with no role one of the other animals, varied by person', () => {
    const kinds = new Set(Array.from({ length: 60 }, (_, i) => personalAnimal({ id: `ig:user${i}` }).species));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    for (const k of kinds) expect(['fish', 'turtle', 'penguin', 'wolf', 'bee']).toContain(k);
    const builds = new Set(Array.from({ length: 60 }, (_, i) => personalAnimal({ id: `ig:user${i}` }).build));
    expect(builds.size).toBe(4);
    expect(personalAnimal({ id: 'ig:user1' }).color).toMatch(/^hsl\(/);
  });
});
