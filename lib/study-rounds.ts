export function nextStudyRounds(existingRounds: number[], count: number) {
  const latestRound = existingRounds.reduce((latest, round) => Math.max(latest, round), 0);
  return Array.from({ length: count }, (_, index) => latestRound + index + 1);
}
