export interface SpellingEvaluation {
  isCorrect: boolean;
  caseOnlyMismatch: boolean;
  normalizedInput: string;
  expectedTerm: string;
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function evaluateSpelling(input: string, targetTerm: string): SpellingEvaluation {
  const normalizedInput = normalizeWhitespace(input);
  const expectedTerm = normalizeWhitespace(targetTerm);
  const isCorrect = normalizedInput.length > 0 && normalizedInput === expectedTerm;
  const caseOnlyMismatch =
    !isCorrect &&
    normalizedInput.length > 0 &&
    normalizedInput.toLowerCase() === expectedTerm.toLowerCase();

  return {
    isCorrect,
    caseOnlyMismatch,
    normalizedInput,
    expectedTerm,
  };
}
