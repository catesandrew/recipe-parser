import { createInterface } from 'node:readline';

export interface Confirm {
  (question: string, defaultAnswer: boolean): Promise<boolean>;
  close(): void;
}

// Ask yes or no questions. At the end of the input each answer is the default.
export function createConfirm(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Confirm {
  const readline = createInterface({ input });
  const lines = readline[Symbol.asyncIterator]();

  const confirm = async (question: string, defaultAnswer: boolean) => {
    for (;;) {
      output.write(`${question} (${defaultAnswer ? 'yes' : 'no'}) `);
      const { done, value } = await lines.next();
      if (done || !value.trim()) return defaultAnswer;

      const match = value.trim().match(/^(?:(y|ye|yes)|n|no)$/i);
      if (match) return Boolean(match[1]);
      output.write('Must respond yes or no\n');
    }
  };
  return Object.assign(confirm, { close: () => readline.close() });
}
