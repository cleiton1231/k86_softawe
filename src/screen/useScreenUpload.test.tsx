import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenAnimation } from "./decode";
import { useScreenUpload } from "./useScreenUpload";

const decode = vi.hoisted(() => vi.fn());

vi.mock("./decode", () => ({
  decodeScreenFile: decode,
}));

function file(name: string): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: "image/gif" });
}

function animation(name: string): ScreenAnimation {
  return {
    width: 240,
    height: 135,
    delayMs: 50,
    frames: [new Uint8ClampedArray([name.charCodeAt(0)])],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  decode.mockReset();
});

describe("useScreenUpload", () => {
  it("ignores a stale decode that resolves after a newer file", async () => {
    const first = deferred<ScreenAnimation>();
    const second = deferred<ScreenAnimation>();
    decode.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => useScreenUpload());
    let firstLoad: Promise<void> = Promise.resolve();
    let secondLoad: Promise<void> = Promise.resolve();

    act(() => {
      firstLoad = result.current.loadFile(file("first.gif"));
    });
    act(() => {
      secondLoad = result.current.loadFile(file("second.gif"));
    });

    await act(async () => {
      second.resolve(animation("second"));
      await secondLoad;
    });
    expect(result.current.state).toMatchObject({
      status: "ready",
      fileName: "second.gif",
    });

    await act(async () => {
      first.resolve(animation("first"));
      await firstLoad;
    });
    expect(result.current.state).toMatchObject({
      status: "ready",
      fileName: "second.gif",
    });
  });

  it("auto-selects 106 frames and scales the delay for a 146-frame GIF", async () => {
    const frames = Array.from({ length: 146 }, () => new Uint8ClampedArray(4));
    decode.mockResolvedValue({ width: 240, height: 135, delayMs: 100, frames });

    const { result } = renderHook(() => useScreenUpload());
    await act(async () => {
      await result.current.loadFile(file("big.gif"));
    });

    expect(result.current.state).toMatchObject({ status: "ready", delayMs: 138 });
    if (result.current.state.status !== "ready") throw new Error("not ready");
    expect(result.current.state.selectedFrames).toHaveLength(106);
    expect(result.current.state.selectedFrames[0]).toBe(0);
    expect(result.current.state.selectedFrames[105]).toBe(145);
  });

  it("sends only the selected frames in order", async () => {
    const frames = [0, 1, 2].map((n) => new Uint8ClampedArray([n]));
    decode.mockResolvedValue({ width: 240, height: 135, delayMs: 80, frames });
    const send = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() => useScreenUpload());
    await act(async () => {
      await result.current.loadFile(file("three.gif"));
    });
    act(() => {
      result.current.toggleSelectedFrame(1);
    });
    await act(async () => {
      await result.current.send({
        writesAllowed: true,
        sendScreenAnimation: send,
      } as never);
    });

    const [animation] = send.mock.calls[0];
    expect(animation.frames).toHaveLength(2);
    expect(Array.from(animation.frames[0])).toEqual([0]);
    expect(Array.from(animation.frames[1])).toEqual([2]);
    expect(animation.delayMs).toBe(80);
  });

  it("re-decodes with contain fit while preserving the selection", async () => {
    const frames = [0, 1, 2].map(() => new Uint8ClampedArray(4));
    const refit = deferred<ScreenAnimation>();
    decode
      .mockResolvedValueOnce({ width: 240, height: 135, delayMs: 80, frames })
      .mockReturnValueOnce(refit.promise);

    const { result } = renderHook(() => useScreenUpload());
    await act(async () => {
      await result.current.loadFile(file("three.gif"));
    });
    act(() => {
      result.current.toggleSelectedFrame(1);
    });
    act(() => {
      result.current.setFit("contain");
    });
    expect(result.current.state).toMatchObject({
      status: "decoding",
      fit: "contain",
    });
    await act(async () => {
      refit.resolve({ width: 240, height: 135, delayMs: 80, frames });
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ status: "ready", fit: "contain" }),
    );

    expect(decode).toHaveBeenLastCalledWith(expect.any(File), { fit: "contain" });
    if (result.current.state.status !== "ready") throw new Error("not ready");
    expect(result.current.state.selectedFrames).toEqual([0, 2]);
  });
});
