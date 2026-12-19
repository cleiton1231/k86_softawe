import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScreenPage from "./Screen";

const { mockUseDeviceContext, mockDecode } = vi.hoisted(() => ({
  mockUseDeviceContext: vi.fn(),
  mockDecode: vi.fn(),
}));

vi.mock("../hid/device-context", () => ({
  useDeviceContext: mockUseDeviceContext,
}));

vi.mock("../screen/decode", () => ({
  decodeScreenFile: mockDecode,
}));

const fakeAnimation = {
  width: 240,
  height: 135,
  delayMs: 80,
  frames: [new Uint8ClampedArray(240 * 135 * 4)],
};

const twoFrameAnimation = {
  ...fakeAnimation,
  frames: [
    new Uint8ClampedArray(240 * 135 * 4),
    new Uint8ClampedArray(240 * 135 * 4),
  ],
};

const writeSession = {
  writesAllowed: true,
  recognized: true,
  definition: { screen: { slots: 5 } },
  sendScreenAnimation: vi.fn().mockResolvedValue(undefined),
};

function context(state: unknown, source?: "webhid" | "demo") {
  const stateWithSource = source
    ? { ...(state as Record<string, unknown>), source }
    : state;
  return {
    state: stateWithSource,
    connect: vi.fn(),
    connectDemo: vi.fn(),
    disconnect: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  delete (window as { k86Native?: unknown }).k86Native;
  mockDecode.mockResolvedValue(fakeAnimation);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ScreenPage", () => {
  it("asks the user to connect when there is no session", () => {
    const onNavigate = vi.fn();
    mockUseDeviceContext.mockReturnValue(context({ status: "disconnected" }));
    render(<ScreenPage onNavigate={onNavigate} />);

    expect(screen.getByText(/Conecte o teclado para enviar/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ir para o Dashboard/i }));
    expect(onNavigate).toHaveBeenCalledWith("dashboard");
  });

  it("loads a GIF, previews frame count and sends after confirmation", async () => {
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: writeSession }, "webhid"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    const input = screen.getByLabelText("Escolher arquivo de imagem ou GIF");
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([1, 2, 3])], "anim.gif", { type: "image/gif" })],
      },
    });

    expect(await screen.findByText(/1 frame/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar para a tela" }));
    expect(screen.getByText(/Confirmar envio para o slot 5/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar envio" }));

    await waitFor(() => expect(writeSession.sendScreenAnimation).toHaveBeenCalled());
    const [animation, options] = writeSession.sendScreenAnimation.mock.calls[0];
    expect(animation.frames).toHaveLength(1);
    expect(options.slot).toBe(4);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(await screen.findByText(/Enviado para o slot 5/i)).toBeInTheDocument();
  });

  it("removes the current frame and sends only the selected frames", async () => {
    const frames = [0, 1, 2].map((n) =>
      new Uint8ClampedArray(240 * 135 * 4).fill(n),
    );
    mockDecode.mockResolvedValue({ width: 240, height: 135, delayMs: 80, frames });
    (window as { k86Native?: unknown }).k86Native = {};
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: writeSession }, "webhid"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
      target: {
        files: [new File([new Uint8Array([1])], "three.gif", { type: "image/gif" })],
      },
    });

    expect(await screen.findByText(/3 frames/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remover frame atual" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar para a tela" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar envio" }));

    await waitFor(() => expect(writeSession.sendScreenAnimation).toHaveBeenCalled());
    const [animation] = writeSession.sendScreenAnimation.mock.calls.at(-1)!;
    expect(animation.frames).toHaveLength(2);
    expect(Array.from(animation.frames[0])).toEqual(Array.from(frames[1]));
    expect(Array.from(animation.frames[1])).toEqual(Array.from(frames[2]));
  });

  it("re-decodes when the user changes the fit to contain", async () => {
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: writeSession }, "webhid"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
      target: {
        files: [new File([new Uint8Array([1])], "pic.png", { type: "image/png" })],
      },
    });
    await screen.findByText(/1 frame/i);
    fireEvent.change(screen.getByLabelText("Enquadramento"), {
      target: { value: "contain" },
    });

    await waitFor(() =>
      expect(mockDecode).toHaveBeenLastCalledWith(expect.any(File), {
        fit: "contain",
      }),
    );
  });

  it("animates the preview through the selected frames", async () => {
    vi.useFakeTimers();
    try {
      mockDecode.mockResolvedValue(twoFrameAnimation);
      (window as { k86Native?: unknown }).k86Native = {};
      mockUseDeviceContext.mockReturnValue(
        context({ status: "connected", session: writeSession }, "webhid"),
      );
      render(<ScreenPage onNavigate={vi.fn()} />);

      fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
        target: {
          files: [new File([new Uint8Array([1, 2])], "anim.gif", { type: "image/gif" })],
        },
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const timeline = screen.getByRole("group", { name: "Frames" });
      expect(screen.getByText(/2 frames/i)).toBeInTheDocument();
      expect(within(timeline).getByRole("button", { name: /^1\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );

      fireEvent.click(screen.getByRole("button", { name: "Reproduzir" }));
      act(() => {
        vi.advanceTimersByTime(80);
      });
      expect(within(timeline).getByRole("button", { name: /^2\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );

      fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
      act(() => {
        vi.advanceTimersByTime(160);
      });
      expect(within(timeline).getByRole("button", { name: /^2\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("jumps to selected frames, loops, pauses on click and stops on edit", async () => {
    vi.useFakeTimers();
    try {
      const frames = [0, 1, 2].map(() => new Uint8ClampedArray(240 * 135 * 4));
      mockDecode.mockResolvedValue({ width: 240, height: 135, delayMs: 80, frames });
      (window as { k86Native?: unknown }).k86Native = {};
      mockUseDeviceContext.mockReturnValue(
        context({ status: "connected", session: writeSession }, "webhid"),
      );
      render(<ScreenPage onNavigate={vi.fn()} />);

      fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
        target: {
          files: [new File([new Uint8Array([1, 2, 3])], "three.gif", { type: "image/gif" })],
        },
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const timeline = screen.getByRole("group", { name: "Frames" });
      expect(
        within(timeline).getByRole("button", { name: /^1\b/ }),
      ).toHaveAccessibleName("1 selecionado");
      fireEvent.click(screen.getByRole("button", { name: "Remover frame atual" }));
      expect(
        within(timeline).getByRole("button", { name: /^1\b/ }),
      ).toHaveAccessibleName("1 excluído");

      fireEvent.click(screen.getByRole("button", { name: "Reproduzir" }));
      // Current frame 0 is excluded, so playback starts immediately at frame 1.
      expect(within(timeline).getByRole("button", { name: /^2\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );
      act(() => {
        vi.advanceTimersByTime(80);
      });
      expect(within(timeline).getByRole("button", { name: /^3\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );
      act(() => {
        vi.advanceTimersByTime(80);
      });
      expect(within(timeline).getByRole("button", { name: /^2\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );

      // Clicking a frame pauses playback.
      fireEvent.click(within(timeline).getByRole("button", { name: /^3\b/ }));
      act(() => {
        vi.advanceTimersByTime(240);
      });
      expect(within(timeline).getByRole("button", { name: /^3\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );

      // Editing the selection while playing also pauses it.
      fireEvent.click(screen.getByRole("button", { name: "Reproduzir" }));
      fireEvent.click(screen.getByRole("button", { name: "Remover frame atual" }));
      act(() => {
        vi.advanceTimersByTime(240);
      });
      expect(within(timeline).getByRole("button", { name: /^3\b/ })).toHaveAttribute(
        "aria-current",
        "true",
      );
      expect(screen.queryByRole("button", { name: "Pausar" })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a decoding error", async () => {
    mockDecode.mockRejectedValue(new Error("GIF inválido"));
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: writeSession }, "webhid"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
      target: {
        files: [new File([new Uint8Array([1])], "broken.gif", { type: "image/gif" })],
      },
    });

    expect(await screen.findByText("GIF inválido")).toBeInTheDocument();
  });

  it("blocks animated GIFs when the native desktop bridge is absent", async () => {
    mockDecode.mockResolvedValue(twoFrameAnimation);
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: writeSession }, "webhid"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
      target: {
        files: [new File([new Uint8Array([1, 2])], "anim.gif", { type: "image/gif" })],
      },
    });

    expect(
      await screen.findByRole("heading", { name: /app desktop/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar para a tela" })).toBeDisabled();
  });

  it("disables sending in demo mode even with a connected fake session", async () => {
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: writeSession }, "demo"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
      target: {
        files: [new File([new Uint8Array([1])], "anim.gif", { type: "image/gif" })],
      },
    });
    await screen.findByText(/1 frame/i);

    expect(screen.getByText(/modo demo/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar para a tela" })).toBeDisabled();
  });

  it("disables sending for a read-only session", async () => {
    const readOnly = { ...writeSession, writesAllowed: false };
    mockUseDeviceContext.mockReturnValue(
      context({ status: "connected", session: readOnly }, "webhid"),
    );
    render(<ScreenPage onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
      target: {
        files: [new File([new Uint8Array([1])], "anim.gif", { type: "image/gif" })],
      },
    });
    await screen.findByText(/1 frame/i);

    expect(screen.getByText(/somente leitura/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar para a tela" })).toBeDisabled();
  });
});
