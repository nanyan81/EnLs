import { evaluateSpelling } from '../spelling';

describe('evaluateSpelling', () => {
  it('accepts exact match with surrounding or collapsed whitespace', () => {
    const res = evaluateSpelling('  Straße  ', 'Straße');
    expect(res.isCorrect).toBe(true);
    expect(res.caseOnlyMismatch).toBe(false);
  });

  it('flags case-only mismatch separately from wrong spelling', () => {
    const res = evaluateSpelling('apfel', 'Apfel');
    expect(res.isCorrect).toBe(false);
    expect(res.caseOnlyMismatch).toBe(true);
  });

  it('rejects empty or incorrect spelling', () => {
    expect(evaluateSpelling('   ', 'Apfel').isCorrect).toBe(false);
    const wrong = evaluateSpelling('Birne', 'Apfel');
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.caseOnlyMismatch).toBe(false);
    expect(wrong.expectedTerm).toBe('Apfel');
  });
});
