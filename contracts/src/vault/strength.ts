/** How hard a password is to guess, from 0 (at once) to 4 (out of reach). */
export type StrengthScore = 0 | 1 | 2 | 3 | 4;

export interface Strength {
  score: StrengthScore;
  /** log10 of the guesses it takes. */
  guessesLog10: number;
}

/** What Pass asks of a master password. */
export const MASTER_PASSWORD_MIN_SCORE: StrengthScore = 3;
export const MASTER_PASSWORD_MIN_LENGTH = 10;
/** Under this score, a saved password counts as weak (the health page). */
export const WEAK_PASSWORD_SCORE: StrengthScore = 3;

type Checker = (password: string, userInputs: string[]) => Strength;

let checker: Promise<Checker> | undefined;

/** zxcvbn and its dictionaries (English, French) are large: loaded on first use. */
function loadChecker(): Promise<Checker> {
  checker ??= Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
    import('@zxcvbn-ts/language-fr'),
  ]).then(([core, common, en, fr]) => {
    const factory = new core.ZxcvbnFactory({
      graphs: common.adjacencyGraphs,
      dictionary: { ...common.dictionary, ...en.dictionary, ...fr.dictionary },
      translations: en.translations,
    });
    return (password, userInputs) => {
      const result = factory.check(password, userInputs);
      return { score: result.score as StrengthScore, guessesLog10: result.guessesLog10 };
    };
  });
  return checker;
}

export async function passwordStrength(
  password: string,
  userInputs: string[] = [],
): Promise<Strength> {
  if (!password) return { score: 0, guessesLog10: 0 };
  return (await loadChecker())(password.slice(0, 256), userInputs);
}
