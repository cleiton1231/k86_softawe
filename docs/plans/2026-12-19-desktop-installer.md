# Instalador desktop (Electron Builder) â€” Implementation Plan

**Goal:** Gerar um instalador Windows x64 do K86 Studio com o `node-hid` funcional, Ã­cone prÃ³prio, fuses de seguranÃ§a e avisos de terceiros, sem depender de `node_modules` no atalho.
**Approach:** Adicionar `electron-builder` como devDependency, configuraÃ§Ã£o em `electron-builder.yml`, scripts de empacotamento e um modo headless `K86_SMOKE=1` no processo principal para verificar o pacote sem abrir janela. Primeiro gerar `--dir` e validar a estrutura; depois gerar o NSIS.
**Spec:** aprovaÃ§Ã£o do usuÃ¡rio em 2026-12-19 (lista de melhorias, item 3).

## Global Constraints

- Sem abrir janela Electron durante a implementaÃ§Ã£o (usuÃ¡rio estÃ¡ jogando).
- Sem novas dependÃªncias de runtime; `electron-builder` entra em devDependencies.
- `node-hid` continua com os prebuilds N-API e precisa ficar fora do ASAR (`asarUnpack`).
- Sem assinatura de cÃ³digo (nÃ£o hÃ¡ certificado); documentar o aviso do SmartScreen.
- Fuses: desabilitar `runAsNode`, `NODE_OPTIONS` e inspeÃ§Ã£o por CLI; manter o app carregando do ASAR.

---

## Task 1: ConfiguraÃ§Ã£o e scripts

**Files:**
- Modify: `package.json` (devDependency `electron-builder`, scripts `package:dir` / `package:win`, configuraÃ§Ã£o `build` ou arquivo separado)
- Create: `electron-builder.yml`
- Modify: `electron/main.cjs` (modo `K86_SMOKE=1`)
- Modify: `.gitignore` (`release/`)

**Interfaces:**
- `npm run package:dir` â†’ `release/win-unpacked/`
- `npm run package:win` â†’ `release/K86-Studio-Setup-0.1.0.exe`
- `K86_SMOKE=1 "release/win-unpacked/K86 Studio.exe"` imprime JSON com `index`, `icon`, `hidDevices` e sai sem criar janela.

- [x] Step 1: instalar `electron-builder@26.18.0` como devDependency.
- [x] Step 2: criar `electron-builder.yml` com:
  - `appId`, `productName`, `directories.output: release`, `directories.buildResources: assets`
  - `files`: `dist/**`, `electron/**`, `assets/k86.ico`, `package.json`
  - `asar: true`, `asarUnpack: node_modules/node-hid/**` (e dependÃªncias nativas se necessÃ¡rio)
  - `npmRebuild: false` (usar prebuilds; nÃ£o compilar com node-gyp)
  - `win.icon: assets/k86.ico`, `win.target: nsis` (x64), `artifactName`
  - `nsis`: `oneClick: false`, `allowToChangeInstallationDirectory: true`, atalhos desktop/menu
  - `electronFuses`: `runAsNode: false`, `enableCookieEncryption: true`, `enableNodeOptionsEnvironmentVariable: false`, `enableNodeCliInspectArguments: false`, `onlyLoadAppFromAsar: true`
- [x] Step 3: adicionar scripts e `.gitignore`.
- [x] Step 4: em `electron/main.cjs`, adicionar `K86_SMOKE` antes de `createWindow()`:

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

- [x] Step 5: `node --check electron/main.cjs`; commit `build: add electron-builder packaging config`.

---

## Task 2: Pacote descompactado e verificaÃ§Ã£o headless

**Files:** nenhum (build artifact em `release/`).

- [x] Step 1: `npm run package:dir`.
- [x] Step 2: inspecionar `release/win-unpacked/resources/`:
  - `app.asar` contÃ©m `electron/main.cjs`, `electron/preload.cjs`, `dist/index.html`, `assets/k86.ico`, `node_modules/node-hid/nodehid.js`.
  - `app.asar.unpacked/node_modules/node-hid/prebuilds/HID-win32-x64/node-napi-v4.node` existe.
- [x] Step 3: rodar `K86_SMOKE=1 "release/win-unpacked/K86 Studio.exe"` e conferir JSON `smoke: true, index: true, icon: true, hidDevices: >= 1`; o processo deve sair sozinho sem janela.
- [x] Step 4: teste de ABI do prebuild com Electron headless, se necessÃ¡rio:
  `ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron.exe -e "const h=require('./release/win-unpacked/resources/app.asar.unpacked/node_modules/node-hid'); console.log(h.devices().length)"`.
- [x] Step 5: se o smoke falhar, corrigir `files`/`asarUnpack`/preload path e repetir.

---

## Task 3: Instalador NSIS

- [x] Step 1: `npm run package:win`.
- [x] Step 2: verificar `release/K86-Studio-Setup-0.1.0.exe` (tamanho, hash SHA-256) e `release/latest.yml` se existir.
- [x] Step 3: nÃ£o executar o instalador (evita popup/escrita no sistema); registrar que a instalaÃ§Ã£o visual fica para o usuÃ¡rio.
- [x] Step 4: atualizar `README.md` (como empacotar, onde fica o instalador, aviso de assinatura/SmartScreen) e `THIRD_PARTY_NOTICES.md` se necessÃ¡rio.
- [x] Step 5: commit `docs: document desktop installer and packaging`.

---

## Task 4: RevisÃ£o independente

- [x] Step 1: rodar `npm run typecheck`, `npm run test:run`, `npm run build`, `npm run check:build`; `npm audit --omit=dev`.
- [x] Step 2: despachar `reviewer` com modelo `opencode-go/deepseek-v4.1-flash` (sem fast), BASE/HEAD do range, sem abrir Electron.
- [x] Step 3: corrigir Critical/Important; repetir verificaÃ§Ãµes; commit e push.

## Self-Review

- Cobertura: instalador NSIS, pacote `--dir`, prebuild nativo fora do ASAR, Ã­cone, fuses, smoke headless, documentaÃ§Ã£o.
- Riscos: `asarUnpack` incorreto quebra o HID; fuses agressivos quebram o carregamento; testar com smoke antes do NSIS.
- Sem popup: o smoke roda o processo principal sem `BrowserWindow`.
