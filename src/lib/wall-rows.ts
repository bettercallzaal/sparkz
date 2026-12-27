// Shares pictures of different shapes out over full rows, so a wall crops nothing and has no gap at
// the end. `shapes` are width over height; `want` is the shapes a good row adds up to (more = lower
// rows). For each picture: the sum of its row and how many are in it, which is all the CSS needs.
export function wallRows(shapes: readonly number[], want: number): { sum: number; count: number }[] {
  const n = shapes.length;
  const cost = [0, ...Array<number>(n).fill(Infinity)];
  const from = Array<number>(n + 1).fill(0);
  for (let end = 1; end <= n; end++) {
    let sum = 0;
    for (let start = end - 1; start >= 0; start--) {
      sum += shapes[start];
      const c = cost[start] + Math.log(sum / want) ** 2;
      if (c < cost[end]) {
        cost[end] = c;
        from[end] = start;
      }
    }
  }
  const out: { sum: number; count: number }[] = [];
  for (let end = n; end > 0; end = from[end]) {
    const row = shapes.slice(from[end], end);
    const sum = row.reduce((a, b) => a + b, 0);
    out.unshift(...row.map(() => ({ sum, count: row.length })));
  }
  return out;
}
