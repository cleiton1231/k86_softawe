import { useCallback, useEffect, useRef, useState } from "react";
import { maxScreenFrames } from "../protocol/screen";
import type { K86Session } from "../session/k86-session";
import {
  decodeScreenFile,
  type ScreenAnimation,
  type ScreenFit,
} from "./decode";
import { autoSelectFrames, selectionDelayMs, toggleFrame } from "./selection";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FRAME_LIMIT = maxScreenFrames();

type EditableFields = {
  fileName: string;
  animation: ScreenAnimation;
  delayMs: number;
  slot: number;
  selectedFrames: number[];
  fit: ScreenFit;
};

export type ScreenUploadState =
  | { status: "idle" }
  | { status: "decoding"; fileName: string; fit: ScreenFit }
  | ({ status: "ready" } & EditableFields)
  | ({ status: "sending"; done: number; total: number } & EditableFields)
  | { status: "done"; fileName: string; slot: number; frameCount: number }
  | { status: "error"; message: string };

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "não foi possível processar a imagem";
}

export function useScreenUpload() {
  const [state, setState] = useState<ScreenUploadState>({ status: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const decodeTokenRef = useRef(0);
  const sourceFileRef = useRef<File | null>(null);

  useEffect(() => {
    return () => {
      decodeTokenRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const loadFile = useCallback(async (file: File) => {
    const token = ++decodeTokenRef.current;
    abortRef.current?.abort();
    abortRef.current = null;

    if (!file.type.startsWith("image/") && !/\.(gif|png|webp|jpe?g)$/i.test(file.name)) {
      setState({ status: "error", message: "selecione um arquivo de imagem ou GIF" });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setState({ status: "error", message: "o arquivo passa do limite de 20 MB" });
      return;
    }

    sourceFileRef.current = file;
    setState({ status: "decoding", fileName: file.name, fit: "cover" });
    try {
      const animation = await decodeScreenFile(file, { fit: "cover" });
      if (token !== decodeTokenRef.current) return;
      const total = animation.frames.length;
      const selectedFrames = autoSelectFrames(total, FRAME_LIMIT);
      const delayMs =
        total > FRAME_LIMIT
          ? selectionDelayMs(animation.delayMs, total, selectedFrames.length)
          : animation.delayMs;
      setState({
        status: "ready",
        fileName: file.name,
        animation,
        delayMs,
        slot: 4,
        selectedFrames,
        fit: "cover",
      });
    } catch (error) {
      if (token !== decodeTokenRef.current) return;
      setState({ status: "error", message: errorMessage(error) });
    }
  }, []);

  const setFit = useCallback(
    (fit: ScreenFit) => {
      if (state.status !== "ready" || state.fit === fit) return;
      const source = sourceFileRef.current;
      if (!source) return;

      const token = ++decodeTokenRef.current;
      const previous = {
        fileName: state.fileName,
        delayMs: state.delayMs,
        slot: state.slot,
        selectedFrames: state.selectedFrames,
      };
      setState({ status: "decoding", fileName: state.fileName, fit });

      void (async () => {
        try {
          const animation = await decodeScreenFile(source, { fit });
          if (token !== decodeTokenRef.current) return;
          const maxIndex = animation.frames.length - 1;
          const kept = previous.selectedFrames.filter((index) => index <= maxIndex);
          const selectedFrames =
            kept.length > 0
              ? kept
              : autoSelectFrames(animation.frames.length, FRAME_LIMIT);
          setState({
            status: "ready",
            fileName: previous.fileName,
            animation,
            delayMs: previous.delayMs,
            slot: previous.slot,
            selectedFrames,
            fit,
          });
        } catch (error) {
          if (token !== decodeTokenRef.current) return;
          setState({ status: "error", message: errorMessage(error) });
        }
      })();
    },
    [state],
  );

  const toggleSelectedFrame = useCallback((index: number) => {
    setState((current) => {
      if (current.status !== "ready") return current;
      const next = toggleFrame(
        current.selectedFrames,
        index,
        current.animation.frames.length,
        FRAME_LIMIT,
      );
      if (next === current.selectedFrames) return current;
      return { ...current, selectedFrames: next };
    });
  }, []);

  const autoSelect = useCallback(() => {
    setState((current) => {
      if (current.status !== "ready") return current;
      const total = current.animation.frames.length;
      const selectedFrames = autoSelectFrames(total, FRAME_LIMIT);
      const delayMs =
        total > FRAME_LIMIT
          ? selectionDelayMs(current.animation.delayMs, total, selectedFrames.length)
          : current.delayMs;
      return { ...current, selectedFrames, delayMs };
    });
  }, []);

  const setDelayMs = useCallback((value: number) => {
    setState((current) => {
      if (current.status !== "ready") return current;
      const delayMs = Math.max(0, Math.min(255, Math.round(value) || 0));
      return { ...current, delayMs };
    });
  }, []);

  const setSlot = useCallback((value: number) => {
    setState((current) => {
      if (current.status !== "ready") return current;
      if (!Number.isInteger(value) || value < 0 || value > 4) return current;
      return { ...current, slot: value };
    });
  }, []);

  const send = useCallback(
    async (session: K86Session) => {
      const current = state;
      if (current.status !== "ready") return;
      if (!session.writesAllowed) {
        setState({
          status: "error",
          message:
            "Este dispositivo está em modo somente leitura; envio de tela indisponível.",
        });
        return;
      }
      if (current.selectedFrames.length === 0) {
        setState({ status: "error", message: "selecione pelo menos um frame" });
        return;
      }

      const selectedAnimation: ScreenAnimation = {
        width: current.animation.width,
        height: current.animation.height,
        delayMs: current.delayMs,
        frames: current.selectedFrames.map(
          (index) => current.animation.frames[index],
        ),
      };

      const controller = new AbortController();
      abortRef.current = controller;
      setState({
        status: "sending",
        fileName: current.fileName,
        animation: current.animation,
        delayMs: current.delayMs,
        slot: current.slot,
        selectedFrames: current.selectedFrames,
        fit: current.fit,
        done: 0,
        total: selectedAnimation.frames.length,
      });

      try {
        await session.sendScreenAnimation(selectedAnimation, {
          slot: current.slot,
          signal: controller.signal,
          onProgress: (done, total) => {
            if (controller.signal.aborted) return;
            setState((latest) =>
              latest.status === "sending" &&
              (latest.done !== done || latest.total !== total)
                ? { ...latest, done, total }
                : latest,
            );
          },
        });
        setState({
          status: "done",
          fileName: current.fileName,
          slot: current.slot,
          frameCount: selectedAnimation.frames.length,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          // Only clear the state when this aborted send still owns it. If a
          // new file/send replaced the controller, keep the newer state.
          if (abortRef.current === controller) {
            setState({ status: "idle" });
          }
          return;
        }
        setState({ status: "error", message: errorMessage(error) });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [state],
  );

  const cancel = useCallback(() => {
    decodeTokenRef.current += 1;
    sourceFileRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    setState({ status: "idle" });
  }, []);

  const reset = useCallback(() => {
    decodeTokenRef.current += 1;
    sourceFileRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    setState({ status: "idle" });
  }, []);

  return {
    state,
    maxFrames: FRAME_LIMIT,
    loadFile,
    setDelayMs,
    setSlot,
    setFit,
    toggleSelectedFrame,
    autoSelect,
    send,
    cancel,
    reset,
  };
}
