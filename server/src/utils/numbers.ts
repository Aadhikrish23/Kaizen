/** One decimal, so that sums such as 0.1 + 0.2 never reach the screen as 0.30000000000000004. */
export const round1 = (n: number): number => Math.round(n * 10) / 10;
