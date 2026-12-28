import { WIDTH, brushStrength, edgeField } from './feelInk';

test('a flat face produces no edges and a vertical line has two boundaries', () => {
  const pixels = new Uint8ClampedArray(9 * 9 * 4).fill(245);
  expect(edgeField(pixels, 9, 9).every(v => v === 0)).toBe(true);
  for (let y = 0; y < 9; y++) {
    const i = 4 * (9*y + 4);
    pixels.fill(0, i, i + 3);
  }
  expect(Array.from(edgeField(pixels, 9, 9).slice(36, 45)))
    .toEqual([0, 0, 0, 255, 0, 255, 0, 0, 0]);
});

test('brush strength falls off smoothly across and beyond a long swipe', () => {
  const start = {x: 5, y: 10};
  const end = {x: 105, y: 10};
  expect(brushStrength(5, 10, start, start)).toBe(1);
  expect(brushStrength(55, 10, start, end)).toBe(1);
  expect(brushStrength(55, 10 + WIDTH / 4, start, end)).toBeCloseTo(0.5);
  const mids = [20, 30, 40, 50].map(y => brushStrength(55, y, start, end));
  expect(mids[0]).toBeLessThan(1);
  expect(mids[3]).toBeGreaterThan(0);
  expect(mids).toEqual([...mids].sort((a, b) => b - a));
  expect(brushStrength(145, 10, start, end)).toBeCloseTo(mids[3]);
});
