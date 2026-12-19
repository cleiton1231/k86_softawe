# Avisos de terceiros — K86 Studio

O K86 Studio é distribuído sob **GPL-3.0-or-later** (veja `LICENSE`).

Esta versão é distribuída principalmente como **código-fonte**. O texto abaixo
cobre as dependências de runtime usadas pelo app e serve de base para uma
distribuição binária futura. Ele não substitui os arquivos de licença de cada
pacote.

## Dependências de runtime

| Pacote | Versão | Licença | Uso |
| --- | --- | --- | --- |
| `react` | 19.3.1 | MIT | interface |
| `react-dom` | 19.3.1 | MIT | renderer |
| `scheduler` | 0.28.0 | MIT | dependência do React |
| `node-hid` | 3.4.0 | MIT OR X11 | acesso HID no processo principal |
| `node-addon-api` | 8.9.2 | MIT | dependência nativa do node-hid |
| `pkg-prebuilds` | 1.1.0 | MIT | prebuilds do node-hid |
| `electron` | 45.3.1 | MIT | runtime desktop |

O `node-hid` inclui o arquivo `LICENSE-bsd.txt` com a licença BSD de Signal 11
Software. O Electron inclui o Chromium e componentes de terceiros; uma
distribuição binária precisa incluir o `LICENSES.chromium.html` gerado pelo
Electron, além dos avisos dos pacotes acima.

## Dependências de desenvolvimento

As dependências de desenvolvimento (Vite, TypeScript, Vitest, Testing Library,
jsdom, concurrently, wait-on) não são enviadas no runtime do aplicativo. Seus
avisos de licença devem ser incluídos apenas se algum artefato delas for
distribuído.

## Distribuição binária

A configuração `electron-builder.yml` já:

1. Inclui `LICENSE` e `THIRD_PARTY_NOTICES.md` em `resources/`.
2. Inclui `LICENSE.electron.txt` e `LICENSES.chromium.html` na raiz do
   `release/win-unpacked/` (o instalador NSIS leva esses arquivos).
3. Empacota apenas o prebuild `HID-win32-x64` do `node-hid` fora do ASAR
   (`app.asar.unpacked`); o JavaScript do módulo fica no ASAR.
4. Aplica os fuses do Electron para desabilitar `runAsNode`, `NODE_OPTIONS` e
   inspeção por linha de comando, habilitar criptografia de cookies, habilitar
   a validação de integridade do ASAR e carregar o app somente do ASAR.

Antes de publicar um binário amplamente:

1. Assinar o executável e o instalador no Windows (não há certificado
   configurado; o SmartScreen avisa).
2. Disponibilizar o código-fonte correspondente sob GPL-3.0-or-later e manter a
   oferta de fonte.
3. Revisar os avisos de licença do Chromium/ffmpeg para a versão do Electron
   usada.

Nada disso é necessário para usar o app a partir do código-fonte com
`npm run electron:start`.
