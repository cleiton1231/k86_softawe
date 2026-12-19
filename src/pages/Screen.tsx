import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import type { RouteId } from "../app/routes";
import { useDeviceContext } from "../hid/device-context";
import { hasNativeHid } from "../hid/native";
import { SCREEN_HEIGHT, SCREEN_WIDTH } from "../protocol/screen";
import type { ScreenFit } from "../screen/decode";
import { useScreenUpload } from "../screen/useScreenUpload";

type ScreenPageProps = {
  onNavigate: (route: RouteId) => void;
};

type FrameButtonProps = {
  index: number;
  current: boolean;
  selected: boolean;
  onSelect: (index: number) => void;
};

const FrameButton = memo(function FrameButton({
  index,
  current,
  selected,
  onSelect,
}: FrameButtonProps) {
  const className = [
    "screen-frame-button",
    selected ? "is-selected" : "is-excluded",
    current ? "is-current" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      className={className}
      aria-current={current ? "true" : undefined}
      onClick={() => onSelect(index)}
    >
      {index + 1}
      <span className="sr-only">
        {selected ? " selecionado" : " excluído"}
      </span>
    </button>
  );
});

export default function ScreenPage({ onNavigate }: ScreenPageProps) {
  const { state: connectionState } = useDeviceContext();
  const session =
    connectionState.status === "connected" ? connectionState.session : undefined;
  const isDemo = connectionState.source === "demo";
  const native = hasNativeHid();
  const {
    state,
    maxFrames,
    loadFile,
    setDelayMs,
    setSlot,
    setFit,
    toggleSelectedFrame,
    autoSelect,
    send,
    cancel,
    reset,
  } = useScreenUpload();
  const [confirming, setConfirming] = useState(false);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageDataRef = useRef<ImageData | null>(null);

  const editable = state.status === "ready" || state.status === "sending";
  const animation = editable ? state.animation : undefined;
  const delayMs = editable ? state.delayMs : 50;
  const slot = editable ? state.slot : 4;
  const fit: ScreenFit =
    state.status === "ready" || state.status === "sending"
      ? state.fit
      : state.status === "decoding"
        ? state.fit
        : "cover";
  const selectedFrames = editable ? state.selectedFrames : [];
  const selectedCount = selectedFrames.length;
  const selectedSet = new Set(selectedFrames);
  const sending = state.status === "sending";
  const currentSelected = selectedSet.has(frameIndex);
  // WebHID takes ~100 ms per feature report; a single frame already has 1.158
  // pages. Animations are only practical through the Electron native bridge.
  const desktopOnly = !native && selectedCount > 1;
  const canSend =
    Boolean(session?.writesAllowed) &&
    !isDemo &&
    !desktopOnly &&
    state.status === "ready" &&
    Boolean(animation) &&
    selectedCount > 0 &&
    selectedCount <= maxFrames;

  useEffect(() => {
    setFrameIndex(0);
    setPlaying(false);
  }, [animation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !animation || animation.frames.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const frame = animation.frames[Math.min(frameIndex, animation.frames.length - 1)];
    const image = imageDataRef.current ?? ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    imageDataRef.current = image;
    image.data.set(frame);
    ctx.putImageData(image, 0, 0);
  }, [animation, frameIndex]);

  useEffect(() => {
    if (!playing) return;
    if (
      !animation ||
      state.status !== "ready" ||
      selectedFrames.length < 2
    ) {
      setPlaying(false);
      return;
    }
    const currentPosition = selectedFrames.indexOf(frameIndex);
    if (currentPosition < 0) {
      // If the preview is parked on an excluded frame, jump to the first
      // selected frame immediately instead of showing the excluded one for a
      // whole delay interval.
      setFrameIndex(selectedFrames[0]);
      return;
    }
    const nextFrame =
      selectedFrames[(currentPosition + 1) % selectedFrames.length];
    // The protocol allows delay 0, but the preview never ticks faster than
    // 10 ms to avoid a runaway timer on very low delays.
    const timer = window.setTimeout(() => {
      setFrameIndex(nextFrame);
    }, Math.max(10, delayMs));
    return () => window.clearTimeout(timer);
  }, [playing, animation, state.status, selectedFrames, frameIndex, delayMs]);

  const selectFrame = useCallback((index: number) => {
    setPlaying(false);
    setFrameIndex(index);
  }, []);

  const toggleCurrentFrame = () => {
    setPlaying(false);
    toggleSelectedFrame(frameIndex);
  };

  const handleAutoSelect = () => {
    setPlaying(false);
    autoSelect();
  };

  const chooseFile = () => {
    setConfirming(false);
    fileInputRef.current?.click();
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setConfirming(false);
    if (file) void loadFile(file);
  };

  const confirmSend = () => {
    if (!session || !canSend) return;
    setConfirming(false);
    void send(session);
  };

  const sourceFrameCount = animation?.frames.length ?? 1;
  const estimatedFrames = selectedCount || sourceFrameCount;
  const estimatedSeconds = Math.max(1, Math.ceil(estimatedFrames * 3.6));
  const estimatedTime =
    estimatedSeconds < 60
      ? `${estimatedSeconds} s`
      : `~${Math.ceil(estimatedSeconds / 60)} min`;

  return (
    <section className="page screen-page" aria-labelledby="screen-title">
      <header className="page-header">
        <p className="eyebrow">Fase 2 · tela</p>
        <h2 id="screen-title">Screen</h2>
        <p className="lede">
          Envie uma imagem ou um GIF para a tela TFT 240x135 do K86. O preview
          e a decodificação acontecem no seu computador; nada sai daqui.
        </p>
      </header>

      {!session ? (
        <div className="screen-connect-card">
          <span className="phase-tag">Desconectado</span>
          <h3>Conecte o teclado para enviar</h3>
          <p>
            O envio grava na tela do teclado. Conecte o K86 por cabo USB no
            Dashboard e volte para esta página.
          </p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onNavigate("dashboard")}
          >
            Ir para o Dashboard
          </button>
        </div>
      ) : null}

      {session && !session.writesAllowed ? (
        <div className="screen-readonly-card" role="note">
          <span className="phase-tag">Somente leitura</span>
          <h3>Envio de tela ainda não validado para esta revisão</h3>
          <p>
            O modelo foi reconhecido, mas a gravação na tela está desabilitada
            para esta família até a validação em hardware. O preview continua
            disponível.
          </p>
        </div>
      ) : null}

      {isDemo ? (
        <div className="screen-demo-card" role="note">
          <span className="demo-badge">Demo</span>
          <p>
            No modo demo o preview e a timeline funcionam, mas o envio fica
            desativado. Conecte o K86 real para gravar na tela.
          </p>
        </div>
      ) : null}

      {desktopOnly ? (
        <div className="screen-readonly-card" role="note">
          <span className="phase-tag">App desktop</span>
          <h3>Animações exigem o app desktop</h3>
          <p>
            No navegador, o WebHID leva cerca de 100 ms por página e um GIF
            levaria horas. Abra o K86 Studio no Electron para enviar animações.
            Imagens estáticas continuam disponíveis no navegador.
          </p>
        </div>
      ) : null}

      <div className="screen-grid">
        <section className="screen-panel" aria-labelledby="screen-preview-title">
          <div className="screen-panel-head">
            <div>
              <p className="eyebrow">Preview</p>
              <h3 id="screen-preview-title">Tela do teclado</h3>
            </div>
            <span className="screen-size-label">240 × 135 · RGB565</span>
          </div>

          <div className="screen-preview-frame">
            <canvas
              ref={canvasRef}
              width={SCREEN_WIDTH}
              height={SCREEN_HEIGHT}
              className="screen-canvas"
              aria-label="Preview da tela do teclado"
            />
            {!animation ? (
              <p className="screen-preview-empty">
                Escolha uma imagem ou GIF para começar.
              </p>
            ) : null}
          </div>

          {animation ? (
            <div className="screen-frame-strip">
              <p className="screen-frame-meta">
                {animation.frames.length} frame
                {animation.frames.length === 1 ? "" : "s"} · selecionados{" "}
                {selectedCount}/{maxFrames}
              </p>
              <div className="screen-timeline" role="group" aria-label="Frames">
                {animation.frames.map((_, index) => (
                  <FrameButton
                    key={index}
                    index={index}
                    current={index === frameIndex}
                    selected={selectedSet.has(index)}
                    onSelect={selectFrame}
                  />
                ))}
              </div>
              {animation.frames.length > 1 ? (
                <div className="screen-editor-controls">
                  {selectedCount > 1 ? (
                    <button
                      type="button"
                      className="button"
                      onClick={() => setPlaying((value) => !value)}
                    >
                      {playing ? "Pausar" : "Reproduzir"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="button"
                    onClick={toggleCurrentFrame}
                    disabled={
                      state.status !== "ready" ||
                      (currentSelected
                        ? selectedCount <= 1
                        : selectedCount >= maxFrames)
                    }
                  >
                    {currentSelected
                      ? "Remover frame atual"
                      : "Incluir frame atual"}
                  </button>
                  <button
                    type="button"
                    className="button"
                    onClick={handleAutoSelect}
                    disabled={state.status !== "ready"}
                  >
                    {animation.frames.length > maxFrames
                      ? `Selecionar ${maxFrames} (automático)`
                      : "Selecionar todos"}
                  </button>
                </div>
              ) : null}
              {animation.frames.length > maxFrames ? (
                <p className="screen-editor-note">
                  O GIF tem {animation.frames.length} frames; o limite da tela é{" "}
                  {maxFrames}. A seleção automática distribui os frames por igual
                  e ajusta o delay para manter a duração.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="screen-controls" aria-labelledby="screen-controls-title">
          <h3 id="screen-controls-title">Enviar para a tela</h3>

          <div className="screen-file-field">
            <span>Arquivo</span>
            <input
              ref={fileInputRef}
              className="screen-file-input"
              type="file"
              accept="image/png,image/gif,image/webp,image/jpeg"
              onChange={handleFile}
              aria-label="Escolher arquivo de imagem ou GIF"
            />
            <button type="button" className="button" onClick={chooseFile}>
              Escolher imagem ou GIF
            </button>
          </div>

          <div className="screen-field-row">
            <label>
              <span>Delay (ms)</span>
              <input
                type="number"
                min={0}
                max={255}
                value={delayMs}
                disabled={!animation || sending}
                onChange={(event) => setDelayMs(Number(event.target.value))}
              />
            </label>
            <label>
              <span>Slot</span>
              <select
                value={slot}
                disabled={!animation || sending}
                onChange={(event) => setSlot(Number(event.target.value))}
              >
                {[0, 1, 2, 3, 4].map((value) => (
                  <option key={value} value={value}>
                    Slot {value + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Enquadramento</span>
              <select
                value={fit}
                disabled={!animation || sending}
                onChange={(event) => setFit(event.target.value as ScreenFit)}
              >
                <option value="cover">Cobrir (cover)</option>
                <option value="contain">Conter (contain)</option>
              </select>
            </label>
          </div>

          {state.status === "decoding" ? (
            <p className="screen-status" role="status">
              Lendo {state.fileName}...
            </p>
          ) : null}

          {state.status === "error" ? (
            <div className="screen-error" role="alert">
              <p>{state.message}</p>
              <button type="button" className="button" onClick={reset}>
                Tentar outro arquivo
              </button>
            </div>
          ) : null}

          {state.status === "done" ? (
            <div className="screen-success" role="status">
              <p>
                Enviado para o slot {state.slot + 1} ({state.frameCount} frame
                {state.frameCount === 1 ? "" : "s"}).
              </p>
              <p>O conteúdo anterior do slot pode ter sido substituído.</p>
              <button type="button" className="button" onClick={reset}>
                Enviar outra imagem
              </button>
            </div>
          ) : null}

          {sending ? (
            <div className="screen-progress" role="status">
              <p>
                Enviando frame {state.done} de {state.total}...
              </p>
              <progress value={state.done} max={state.total} />
              <button type="button" className="button" onClick={cancel}>
                Cancelar envio
              </button>
            </div>
          ) : null}

          {confirming ? (
            <div className="screen-confirm" role="alertdialog" aria-labelledby="screen-confirm-title">
              <h4 id="screen-confirm-title">Confirmar envio para o slot {slot + 1}?</h4>
              <p>
                Isso grava na flash da tela e pode substituir o conteúdo atual
                do slot. Use cabo USB. Tempo estimado: {estimatedTime}; a carga
                do computador e o cabo podem aumentar esse tempo.
              </p>
              {animation && selectedCount !== animation.frames.length ? (
                <p>
                  Serão enviados {selectedCount} de {animation.frames.length}{" "}
                  frames.
                </p>
              ) : null}
              <div className="screen-confirm-actions">
                <button type="button" className="button button-primary" onClick={confirmSend}>
                  Confirmar envio
                </button>
                <button type="button" className="button" onClick={() => setConfirming(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="button button-primary screen-send-button"
              disabled={!canSend}
              onClick={() => setConfirming(true)}
            >
              Enviar para a tela
            </button>
          )}

          <p className="screen-safety">
            Gravação na flash da tela. O conteúdo anterior do slot pode ser
            substituído. Não há erase de flash nesta tela. O envio exige cabo
            USB.
          </p>
        </section>
      </div>
    </section>
  );
}
