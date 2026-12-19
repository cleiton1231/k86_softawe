import { describe, expect, it } from "vitest";
import {
  assertDecodableFrames,
  assertFrameBudget,
  assertSourceDimensions,
  clampDelayMs,
  fitContain,
  fitToScreen,
} from "./decode";

describe("fitToScreen", () => {
  it("keeps an exact 16:9 source unchanged", () => {
    expect(fitToScreen({ width: 480, height: 270 })).toEqual({
      sx: 0,
      sy: 0,
      sw: 480,
      sh: 270,
    });
  });

  it("crops a square source vertically", () => {
    const f = fitToScreen({ width: 100, height: 100 });
    expect(f.sx).toBe(0);
    expect(f.sy).toBeCloseTo(21.875);
    expect(f.sw).toBe(100);
    expect(f.sh).toBeCloseTo(56.25);
  });

  it("crops a wide source horizontally", () => {
    const f = fitToScreen({ width: 1000, height: 100 });
    expect(f.sx).toBeCloseTo(411.111111, 3);
    expect(f.sy).toBe(0);
    expect(f.sw).toBeCloseTo(177.777778, 3);
    expect(f.sh).toBe(100);
  });

  it("handles a 1x1 source", () => {
    const f = fitToScreen({ width: 1, height: 1 });
    expect(f.sx).toBe(0);
    expect(f.sy).toBeCloseTo(0.21875);
    expect(f.sw).toBe(1);
    expect(f.sh).toBeCloseTo(0.5625);
  });
});

describe("clampDelayMs", () => {
  it("clamps to the protocol's 8-bit delay range", () => {
    expect(clampDelayMs(0)).toBe(10);
    expect(clampDelayMs(50)).toBe(50);
    expect(clampDelayMs(999)).toBe(255);
    expect(clampDelayMs(Number.NaN)).toBe(50);
  });
});

describe("fitContain", () => {
  it("keeps an exact 16:9 source full-bleed", () => {
    expect(fitContain({ width: 480, height: 270 })).toEqual({
      dx: 0,
      dy: 0,
      dw: 240,
      dh: 135,
    });
  });

  it("pillarboxes a square source", () => {
    const r = fitContain({ width: 100, height: 100 });
    expect(r.dw).toBeCloseTo(135);
    expect(r.dh).toBeCloseTo(135);
    expect(r.dx).toBeCloseTo(52.5);
    expect(r.dy).toBe(0);
  });

  it("letterboxes a wide source", () => {
    const r = fitContain({ width: 1000, height: 100 });
    expect(r.dw).toBeCloseTo(240);
    expect(r.dh).toBeCloseTo(24);
    expect(r.dx).toBe(0);
    expect(r.dy).toBeCloseTo(55.5);
  });
});

describe("decode guards", () => {
  it("accepts the 106-frame budget and rejects one more frame", () => {
    expect(() => assertFrameBudget(106)).not.toThrow();
    expect(() => assertFrameBudget(107)).toThrow(/106/);
  });

  it("accepts up to 400 decodable frames but rejects 401", () => {
    expect(() => assertDecodableFrames(400)).not.toThrow();
    expect(() => assertDecodableFrames(401)).toThrow(/400/);
  });

  it("rejects zero, oversized dimensions and huge pixel counts", () => {
    expect(() => assertSourceDimensions(240, 135)).not.toThrow();
    expect(() => assertSourceDimensions(0, 135)).toThrow(/dimens/i);
    expect(() => assertSourceDimensions(8193, 1)).toThrow(/dimens/i);
    expect(() => assertSourceDimensions(4096, 8192)).toThrow(/dimens/i);
  });
});
