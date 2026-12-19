# Instalador desktop (Electron Builder) — Implementation Plan

**Goal:** Gerar um instalador Windows x64 do K86 Studio com o `node-hid` funcional, ícone próprio, fuses de segurança e avisos de terceiros, sem depender de `node_modules` no atalho.
**Approach:** Adicionar `electron-builder` como devDependency, configuração em `electron-builder.yml`, scripts de empacotamento e um modo headless `K86_SMOKE=1` no processo principal para verificar o pacote sem abrir janela. Primeiro gerar `--dir` e validar a estrutura; depois gerar o NSIS.
**Spec:** aprovação do usuário em 2026-12-19 (lista de melhorias, item 3).

## Global Constraints

- Sem abrir janela Electron durante a implementação (usuário está jogando).
- Sem novas dependências de runtime; `electron-builder` entra em devDependencies.
- `node-hid` continua com os prebuilds N-API e precisa ficar fora do ASAR (`asarUnpack`).
- Sem assinatura de código (não há certificado); documentar o aviso do SmartScreen.
- Fuses: desabilitar `runAsNode`, `NODE_OPTIONS` e inspeção por CLI; manter o app carregando do ASAR.

---

## Task 1: Configuração e scripts

**Files:**
- Modify: `package.json` (devDependency `electron-builder`, scripts `package:dir` / `package:win`, configuração `build` ou arquivo separado)
- Create: `electron-builder.yml`
- Modify: `electron/main.cjs` (modo `K86_SMOKE=1`)
- Modify: `.gitignore` (`release/`)

**Interfaces:**
- `npm run package:dir` → `release/win-unpacked/`
- `npm run package:win` → `release/K86-Studio-Setup-0.1.0.exe`
- `K86_SMOKE=1 "release/win-unpacked/K86 Studio.exe"` imprime JSON com `index`, `icon`, `hidDevices` e sai sem criar janela.

- [ ] Step 1: instalar `electron-builder@26.18.0` como devDependency.
- [ ] Step 2: criar `electron-builder.yml` com:
  - `appId`, `productName`, `directories.output: release`, `directories.buildResources: assets`
  - `files`: `dist/**`, `electron/**`, `assets/k86.ico`, `package.json`
  - `asar: true`, `asarUnpack: node_modules/node-hid/**` (e dependências nativas se necessário)
  - `npmRebuild: false` (usar prebuilds; não compilar com node-gyp)
  - `win.icon: assets/k86.ico`, `win.target: nsis` (x64), `artifactName`
  - `nsis`: `oneClick: false`, `allowToChangeInstallationDirectory: true`, atalhos desktop/menu
  - `electronFuses`: `runAsNode: false`, `enableCookieEncryption: true`, `enableNodeOptionsEnvironmentVariable: false`, `enableNodeCliInspectArguments: false`, `onlyLoadAppFromAsar: true`
- [ ] Step 3: adicionar scripts e `.gitignore`.
- [ ] Step 4: em `electron/main.cjs`, adicionar `K86_SMOKE` antes de `createWindow()`:

```js
if (process.env.K86_SMOKE === "1") {
  const fs = require("node:fs");
  const hid = require("node-hid");
  console.log(JSON.stringify({
    smoke: true,
    index: fs.existsSync(DIST_INDEX),
    icon: fs.existsSync(path.join(__dirname, "..", "assets", "k86.ico")),
    hidDevices: hid.devices().length,
  }));
  app.quit();
  return;
}
```

- [ ] Step 5: `node --check electron/main.cjs`; commit `build: add electron-builder packaging config`.

---

## Task 2: Pacote descompactado e verificação headless

**Files:** nenhum (build artifact em `release/`).

- [ ] Step 1: `npm run package:dir`.
- [ ] Step 2: inspecionar `release/win-unpacked/resources/`:
  - `app.asar` contém `electron/main.cjs`, `electron/preload.cjs`, `dist/index.html`, `assets/k86.ico`, `node_modules/node-hid/nodehid.js`.
  - `app.asar.unpacked/node_modules/node-hid/prebuilds/HID-win32-x64/node-napi-v4.node` existe.
- [ ] Step 3: rodar `K86_SMOKE=1 "release/win-unpacked/K86 Studio.exe"` e conferir JSON `smoke: true, index: true, icon: true, hidDevices: >= 1`; o processo deve sair sozinho sem janela.
- [ ] Step 4: teste de ABI do prebuild com Electron headless, se necessário:
  `ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron.exe -e "const h=require('./release/win-unpacked/resources/app.asar.unpacked/node_modules/node-hid'); console.log(h.devices().length)"`.
- [ ] Step 5: se o smoke falhar, corrigir `files`/`asarUnpack`/preload path e repetir.

---

## Task 3: Instalador NSIS

- [ ] Step 1: `npm run package:win`.
- [ ] Step 2: verificar `release/K86-Studio-Setup-0.1.0.exe` (tamanho, hash SHA-256) e `release/latest.yml` se existir.
- [ ] Step 3: não executar o instalador (evita popup/escrita no sistema); registrar que a instalação visual fica para o usuário.
- [ ] Step 4: atualizar `README.md` (como empacotar, onde fica o instalador, aviso de assinatura/SmartScreen) e `THIRD_PARTY_NOTICES.md` se necessário.
- [ ] Step 5: commit `docs: document desktop installer and packaging`.

---

## Task 4: Revisão independente

- [ ] Step 1: rodar `npm run typecheck`, `npm run test:run`, `npm run build`, `npm run check:build`; `npm audit --omit=dev`.
- [ ] Step 2: despachar `reviewer` com modelo `opencode-go/deepseek-v4.1-flash` (sem fast), BASE/HEAD do range, sem abrir Electron.
- [ ] Step 3: corrigir Critical/Important; repetir verificações; commit e push.

## Self-Review

- Cobertura: instalador NSIS, pacote `--dir`, prebuild nativo fora do ASAR, ícone, fuses, smoke headless, documentação.
- Riscos: `asarUnpack` incorreto quebra o HID; fuses agressivos quebram o carregamento; testar com smoke antes do NSIS.
- Sem popup: o smoke roda o processo principal sem `BrowserWindow`.
