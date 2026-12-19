import { describe, expect, it } from "vitest";
import { autoSelectFrames, selectionDelayMs, toggleFrame } from "./selection";

describe("autoSelectFrames", () => {
  it("selects every frame when the GIF fits", () => {
    expect(autoSelectFrames(3, 106)).toEqual([0, 1, 2]);
  });

  it("selects exactly 106 evenly spaced frames and keeps first and last", () => {
    const selected = autoSelectFrames(146, 106);
    expect(selected).toHaveLength(106);
    expect(selected[0]).toBe(0);
    expect(selected[105]).toBe(145);
    expect(new Set(selected).size).toBe(106);
  });

  it("spaces small selections explicitly", () => {
    expect(autoSelectFrames(5, 3)).toEqual([0, 2, 4]);
    expect(autoSelectFrames(10, 4)).toEqual([0, 3, 6, 9]);
  });

  it("returns an empty list for an empty GIF", () => {
    expect(autoSelectFrames(0, 106)).toEqual([]);
  });
});

describe("selectionDelayMs", () => {
  it("scales delay to preserve total duration", () => {
    expect(selectionDelayMs(100, 146, 106)).toBe(138);
    expect(selectionDelayMs(100, 146, 73)).toBe(200);
    expect(selectionDelayMs(100, 21, 21)).toBe(100);
  });

  it("clamps to the protocol range", () => {
    expect(selectionDelayMs(255, 200, 50)).toBe(255);
    expect(selectionDelayMs(10, 200, 50)).toBe(40);
  });
});

describe("toggleFrame", () => {
  it("adds and removes a frame, keeping the list sorted", () => {
    expect(toggleFrame([0, 2], 1, 3, 106)).toEqual([0, 1, 2]);
    expect(toggleFrame([0, 1, 2], 1, 3, 106)).toEqual([0, 2]);
  });

  it("keeps at least one frame and respects the limit", () => {
    expect(toggleFrame([0], 0, 3, 106)).toEqual([0]);
    expect(toggleFrame([0, 1], 2, 3, 2)).toEqual([0, 1]);
  });
});
