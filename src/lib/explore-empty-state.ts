export function isMusicOnlyFilterEmpty(input: {
  music: boolean;
  query: string;
  types: number;
  statuses: number;
  otherFlags: number;
}): boolean {
  return input.music && !input.query && input.types === 0 && input.statuses === 0 && input.otherFlags === 0;
}
