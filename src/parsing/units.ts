import { plural } from './inflect';

// 160 degrees F -> 160°F. A match from every digit of a very long number would take
// quadratic time, so the digits have a limit. The digits before it stay as they are.
export function substituteDegree(str?: string | null): string {
  if (!str) return '';

  return str.replace(
    /(\d{1,4}\s)degrees?(?:\sf(?:ahrenheit)?\b)?/gi,
    // '350 degree F for 30 minutes' --> ["350 degree F", "350 "]
    (_match, degrees: string) => degrees.trim() + '°F',
  );
}

const containers = ['bag', 'can'];

export const altMeasurementTerms: readonly string[] = [
  ...containers,
  ...containers.map(plural),
].sort();
