// How big each picture on the Explore wall is. The first is four squares, and just enough
// others are two squares wide that the wall ends in a full row, at four columns and at two.
export type WallSize = "big" | "wide" | "one";

const WIDE_AT = [5, 8, 11];

export function wallSizes(count: number): WallSize[] {
  const sizes = Array.from({ length: count }, (): WallSize => "one");
  // Too few to build a wall from: all the same size.
  if (count < 13) return sizes;
  sizes[0] = "big";
  const short = (4 - ((count + 3) % 4)) % 4;
  for (const at of WIDE_AT.slice(0, short)) sizes[at] = "wide";
  return sizes;
}
