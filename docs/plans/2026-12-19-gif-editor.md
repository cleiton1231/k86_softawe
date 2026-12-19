# Editor de GIF (seleÃ§Ã£o, enquadramento e preview) â€” Implementation Plan

**Goal:** Permitir carregar GIFs com mais de 106 frames, escolher atÃ© 106 frames, ajustar delay e enquadramento (`cover`/`contain`) e ver um preview animado antes de enviar para a tela do K86.
**Approach:** Um mÃ³dulo puro de seleÃ§Ã£o; `decodeScreenFile` passa a aceitar `fit` e a decodificar atÃ© 400 frames; o hook mantÃ©m seleÃ§Ã£o/fit e filtra os frames no envio; a pÃ¡gina Screen ganha controles e playback do preview em canvas.
**Spec:** aprovaÃ§Ã£o do usuÃ¡rio em 2026-12-19 (mensagem â€œpode fazerâ€ apÃ³s a lista de melhorias).

## Global Constraints

- Tela 240Ã—135, RGB565 coluna-maior; limite da tela = 106 frames; delay 0..255 ms.
- Nenhuma dependÃªncia nova; nenhuma chamada de rede; nenhuma janela Electron durante a implementaÃ§Ã£o.
- Strings da UI em portuguÃªs; manter o comportamento existente para imagens estÃ¡ticas e GIFs com atÃ© 106 frames.
- Cada task termina com testes verdes e commit prÃ³prio.

---

## Task 1: SeleÃ§Ã£o de frames (pura)

**Files:**
- Create: `src/screen/selection.ts`
- Test: `src/screen/selection.test.ts`

**Interfaces:**
- `autoSelectFrames(total: number, limit: number): number[]`
- `toggleFrame(selected: number[], index: number, total: number, limit: number): number[]`
- `selectionDelayMs(originalDelayMs: number, totalFrames: number, selectedCount: number): number`

- [x] Step 1: escrever `src/screen/selection.test.ts`:

```ts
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
```

- [x] Step 2: rodar `npm.cmd run test:run -- src/screen/selection.test.ts` e confirmar FAIL por mÃ³dulo/testes ausentes.
- [x] Step 3: implementar `selection.ts` com seleÃ§Ã£o uniforme `Math.round(i * (total - 1) / (limit - 1))`, delay `clamp(round(original * total / selectedCount))` e `toggleFrame` mantendo `1..limit` itens Ãºnicos e ordenados.
- [x] Step 4: rodar o teste e confirmar PASS.
- [x] Step 5: commit `test: cover frame selection helpers` / `feat: add frame selection helpers`.

---

## Task 2: Decode com `fit` e teto de ediÃ§Ã£o

**Files:**
- Modify: `src/screen/decode.ts`
- Test: `src/screen/decode.test.ts`

**Interfaces:**
- `export type ScreenFit = "cover" | "contain"`
- `export const MAX_DECODABLE_FRAMES = 400`
- `export function assertDecodableFrames(frameCount: number, limit?: number): void`
- `export function fitContain(source: { width: number; height: number }, targetWidth?: number, targetHeight?: number): { dx: number; dy: number; dw: number; dh: number }`
- `export function decodeScreenFile(file: File, options?: { fit?: ScreenFit }): Promise<ScreenAnimation>`

- [x] Step 1: adicionar a `decode.test.ts`:

```ts
it("accepts up to 400 decodable frames but rejects 401", () => {
  expect(() => assertDecodableFrames(400)).not.toThrow();
  expect(() => assertDecodableFrames(401)).toThrow(/400/);
});

it("computes centered contain rectangles with black bars", () => {
  expect(fitContain({ width: 480, height: 270 })).toEqual({
    dx: 0, dy: 0, dw: 240, dh: 135,
  });
  const square = fitContain({ width: 100, height: 100 });
  expect(square.dw).toBeCloseTo(135);
  expect(square.dh).toBeCloseTo(135);
  expect(square.dx).toBeCloseTo(52.5);
  expect(square.dy).toBe(0);
  const wide = fitContain({ width: 1000, height: 100 });
  expect(wide.dw).toBeCloseTo(240);
  expect(wide.dh).toBeCloseTo(24);
  expect(wide.dy).toBeCloseTo(55.5);
});
```

- [x] Step 2: rodar `decode.test.ts`, confirmar FAIL por funÃ§Ãµes ausentes.
- [x] Step 3: implementar:
  - `assertDecodableFrames` substitui `assertFrameBudget` dentro de `decodeGif` (o limite de 106 continua no envio/`assertFrameBudget`).
  - `fitContain` usa `scale = min(tw/sw, th/sh)` e centraliza.
  - O canvas Ãºnico passa a receber `fit`: no modo `contain` pinta fundo preto e desenha o frame inteiro centralizado; no `cover` mantÃ©m o crop atual.
  - `decodeScreenFile(file, { fit = "cover" })` propaga o fit para GIF e imagem estÃ¡tica.
- [x] Step 4: rodar `decode.test.ts` e confirmar PASS.
- [x] Step 5: commit `feat: support contain fit and larger GIF sources in decoder`.

---

## Task 3: Estado de ediÃ§Ã£o no hook

**Files:**
- Modify: `src/screen/useScreenUpload.ts`
- Test: `src/screen/useScreenUpload.test.tsx`

**Interfaces:**
- Estado `ready`/`sending` ganha `selectedFrames: number[]` e `fit: ScreenFit`.
- Hook expÃµe `setFit(fit: ScreenFit): void`, `toggleSelectedFrame(index: number): void`, `autoSelect(): void`.
- `send(session)` envia `ScreenAnimation` filtrada por `selectedFrames` na ordem selecionada, com `delayMs` atual.

- [x] Step 1: adicionar testes ao `useScreenUpload.test.tsx`:

```ts
it("auto-selects 106 frames and scales the delay for a 146-frame GIF", async () => {
  const frames = Array.from({ length: 146 }, () => new Uint8ClampedArray(4));
  decode.mockResolvedValue({ width: 240, height: 135, delayMs: 100, frames });
  const { result } = renderHook(() => useScreenUpload());
  await act(async () => { await result.current.loadFile(file("big.gif")); });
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
  await act(async () => { await result.current.loadFile(file("three.gif")); });
  act(() => { result.current.toggleSelectedFrame(1); });
  await act(async () => {
    await result.current.send({ writesAllowed: true, sendScreenAnimation: send } as never);
  });
  const [animation] = send.mock.calls[0];
  expect(animation.frames).toHaveLength(2);
  expect(Array.from(animation.frames[0])).toEqual([0]);
  expect(Array.from(animation.frames[1])).toEqual([2]);
  expect(animation.delayMs).toBe(80);
});

it("re-decodes with contain fit while preserving the selection", async () => {
  const frames = [0, 1, 2].map(() => new Uint8ClampedArray(4));
  decode.mockResolvedValue({ width: 240, height: 135, delayMs: 80, frames });
  const { result } = renderHook(() => useScreenUpload());
  await act(async () => { await result.current.loadFile(file("three.gif")); });
  act(() => { result.current.toggleSelectedFrame(1); });
  act(() => { result.current.setFit("contain"); });
  await act(async () => { await Promise.resolve(); });
  expect(decode).toHaveBeenLastCalledWith(expect.any(File), { fit: "contain" });
  if (result.current.state.status !== "ready") throw new Error("not ready");
  expect(result.current.state.fit).toBe("contain");
  expect(result.current.state.selectedFrames).toEqual([0, 2]);
});
```

- [x] Step 2: rodar o arquivo e confirmar FAIL pelos novos campos/comportamentos.
- [x] Step 3: implementar no hook:
  - `loadFile` guarda o `File` em ref, decodifica com `{ fit: "cover" }`, chama `autoSelectFrames` e usa `selectionDelayMs` quando `total > FRAME_LIMIT`.
  - `setFit` re-decodifica o arquivo salvo com o novo fit, preservando `delayMs`, `slot`, `selectedFrames` e usando o token de decode existente.
  - `toggleSelectedFrame` e `autoSelect` atualizam a seleÃ§Ã£o; `autoSelect` ajusta o delay sÃ³ quando o total passa do limite.
  - `send` monta a animaÃ§Ã£o filtrada e usa `selectedFrames.length` como total.
- [x] Step 4: rodar o arquivo e confirmar PASS.
- [x] Step 5: commit `feat: add frame selection and fit state to screen upload`.

---

## Task 4: UI do editor e preview animado

**Files:**
- Modify: `src/pages/Screen.tsx`
- Modify: `src/styles/global.css`
- Test: `src/pages/Screen.test.tsx`

**UI:**
- Meta: `N frames Â· selecionados X/106`.
- Timeline: botÃ£o atual com `aria-current`; frames selecionados com classe `is-selected`; excluÃ­dos com `is-excluded`.
- Controles: `Reproduzir`/`Pausar`, `Incluir frame atual`/`Remover frame atual`, `Selecionar todos` ou `Selecionar 106 (automÃ¡tico)`.
- Campo `Enquadramento` com `Cobrir (cover)` e `Conter (contain)`.
- Aviso quando o GIF passa de 106 frames e o delay foi ajustado.
- Preview animado cicla apenas os frames selecionados no intervalo de `delayMs`; clicar em um frame ou editar a seleÃ§Ã£o pausa o preview.

- [x] Step 1: adicionar a `Screen.test.tsx`:

```ts
it("removes the current frame and sends only the selected frames", async () => {
  const frames = [0, 1, 2].map((n) => new Uint8ClampedArray(240 * 135 * 4).fill(n));
  mockDecode.mockResolvedValue({ width: 240, height: 135, delayMs: 80, frames });
  (window as { k86Native?: unknown }).k86Native = {};
  mockUseDeviceContext.mockReturnValue(
    context({ status: "connected", session: writeSession }, "webhid"),
  );
  render(<ScreenPage onNavigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
    target: { files: [new File([new Uint8Array([1])], "three.gif", { type: "image/gif" })] },
  });
  expect(await screen.findByText(/3 frames/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remover frame atual" }));
  fireEvent.click(screen.getByRole("button", { name: "Enviar para a tela" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar envio" }));
  await waitFor(() => expect(writeSession.sendScreenAnimation).toHaveBeenCalled());
  const [animation] = writeSession.sendScreenAnimation.mock.calls.at(-1)!;
  expect(animation.frames).toHaveLength(2);
  expect(Array.from(animation.frames[0])).toEqual(Array.from(frames[1]));
});
```

```ts
it("re-decodes when the user changes the fit to contain", async () => {
  mockDecode.mockResolvedValue(fakeAnimation);
  mockUseDeviceContext.mockReturnValue(
    context({ status: "connected", session: writeSession }, "webhid"),
  );
  render(<ScreenPage onNavigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Escolher arquivo de imagem ou GIF"), {
    target: { files: [new File([new Uint8Array([1])], "pic.png", { type: "image/png" })] },
  });
  await screen.findByText(/1 frame/i);
  fireEvent.change(screen.getByLabelText("Enquadramento"), {
    target: { value: "contain" },
  });
  await waitFor(() =>
    expect(mockDecode).toHaveBeenLastCalledWith(expect.any(File), { fit: "contain" }),
  );
});
```

- [x] Step 2: rodar `Screen.test.tsx` e confirmar FAIL pelos controles ausentes.
- [x] Step 3: implementar a UI:
  - extrair `selectedFrames`, `fit` do estado;
  - adicionar `playing` + efeito `setTimeout` para ciclar `frameIndex` nos selecionados;
  - desenhar `animation.frames[frameIndex]` (jÃ¡ existente) e atualizar os botÃµes/controles;
  - `canSend` exige `selectedFrames.length > 0`; a estimativa e o total usam `selectedFrames.length`;
  - o diÃ¡logo de confirmaÃ§Ã£o informa quantos frames serÃ£o enviados quando a seleÃ§Ã£o for parcial;
  - estilos para `.is-selected`, `.is-excluded`, `.screen-editor-controls`, `.screen-editor-note` e `.screen-field-row` com 3 colunas.
- [x] Step 4: rodar `Screen.test.tsx` e confirmar PASS.
- [x] Step 5: commit `feat: add GIF selection, fit and animated preview to Screen`.

---

## Task 5: VerificaÃ§Ã£o, revisÃ£o independente e publicaÃ§Ã£o

- [x] Rodar `npm.cmd run typecheck`, `npm.cmd run test:run`, `npm.cmd run build`, `npm.cmd run check:build`.
- [x] Revisar o diff com subagente `reviewer` usando o modelo DeepSeek padrÃ£o sem fast (`opencode-go/deepseek-v4.1-flash`), passando `BASE_SHA` e `HEAD_SHA`, requisitos e mÃ©todo somente leitura.
- [x] Corrigir achados Critical/Important; repetir testes.
- [x] Commit final e `git push origin screen-gif:main`.
- [x] Atualizar `README.md` com o editor de GIF e a limitaÃ§Ã£o de 400 frames de decodificaÃ§Ã£o.

## Self-Review

- Cobertura: seleÃ§Ã£o, delay preservando duraÃ§Ã£o, fit cover/contain, preview animado, envio filtrado, aviso de limite.
- Riscos: re-decode ao trocar fit; preservar seleÃ§Ã£o; preview de frame excluÃ­do; nÃ£o quebrar imagens estÃ¡ticas.
- Sem novas dependÃªncias; sem mudanÃ§a no protocolo da tela.
