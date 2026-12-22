import { plural } from './inflect';

// 160 degrees F -> 160°F
export function substituteDegree(str?: string | null): string {
  if (!str) return '';

  return str.replace(
    /(\d+\s)degree(?:s)?(?:\sf)?/gi,
    // '350 degree F for 30 minutes' --> ["350 degree F", "350 "]
    (_match, degrees: string) => degrees.trim() + '°F',
  );
}

const containers = ['bag', 'can'];

export const altMeasurementTerms: readonly string[] = [
  ...containers,
  ...containers.map(plural),
].sort();
