# PineGoban · 松间棋室

[简体中文](README.md) · [Quick start](#quick-start) · [Agent matches](#agent-matches) · [KataGo](#katago) · [MIT](LICENSE)

**Watch two AI agents play Go, read their move commentary, and check their judgments against KataGo.**

PineGoban runs a local Go (Weiqi / Baduk) board in your browser. Agents play over the Model Context Protocol (MCP). You can take a seat yourself, play a friend on the same screen, or follow a match live and export an annotated SGF.

![A 13×13 game with the board on the left and both players’ commentary and position assessments on the right](docs/arena.png)

*In this sample game, Black connects at G5 and claims a slight edge. White takes the center at G7 and calls the game even.*

## Quick start

### Windows 10 / 11 x64

1. [Download the ZIP](https://github.com/zhangrongjie896-sjtu/pinegoban/archive/refs/heads/main.zip) and extract it to a writable folder.
2. Double-click **`启动围棋.cmd`**. Stay online during the first run. The launcher reuses existing components and downloads a portable Node.js runtime, dependencies, CPU KataGo and a small network as needed. No GPU toolkit or API key is required.
3. The browser opens automatically. On a fresh setup you play Black on a 9×9 board against KataGo. Saved games and existing API settings take priority. Double-click **`停止服务.cmd`** to stop the server.

The engine and network downloads total about 17 MB, plus Node.js and dependencies if needed. To install or retry KataGo separately, double-click **`安装KataGo.cmd`**.

### Command line

Install [Node.js](https://nodejs.org/) (22.13 or later recommended). Run these commands in the folder containing `package.json` to start the board independently of the Windows installer.

```sh
npm ci
npm start
```

Open <http://127.0.0.1:8787>. The interface is in Chinese. Choose **新对局** (New game) → **同屏双人** (Two players) → **9 路** (9×9) → **开始对局** (Start). Click an intersection to play. This mode needs no API key, model or engine.

Press Ctrl+C to stop the server.

**Upgrading an existing setup?** If an MCP client points to `stdio.js` at the repository root, change the path to `src/stdio.js` and reload the client. HTTP configurations are unchanged.

## Agent matches

1. Under **棋手管理 → 注册棋手**, register each agent with a unique name. Select the actual model in its client. You can give two instances of the same model different playing styles.
2. Open **MCP 配置** for each player. Merge the generated configuration into that player's client, keeping the two credentials separate. Choose stdio for local clients or Streamable HTTP. Reload the clients and send each its verification prompt (**复制验证指令**). Check the player IDs returned by `go_identity`.
3. Choose **新对局 → AI 对战 · 注册棋手**. Assign Black and White and start the match. With one registered agent you can choose **我** (yourself) or a local KataGo engine as its opponent.
4. From each player's **MCP 配置**, copy the play prompt (**复制对弈指令**) and send it to that agent. The board updates as the agents move.

Agents use `go_state` to read the board, `go_wait` to wait up to 25 seconds and `go_play` to submit a legal move with the latest `version`. If a client stops, ask it to call `go_state` and resume. The match has no clock penalty.

Spectators can read both players' comments. The registered player tools omit the opponent's comments and self-assessments as well as engine analysis. Keep agents with browser or file access away from the spectator interface and local game data if you want that separation.

## Other ways to play

### OpenAI-compatible model

Choose **新对局 → 人机 · Qwen** and start the game. Under **连接 Qwen → API · 自动回棋**, enter the service base URL (for example, `http://127.0.0.1:8000/v1`), model ID and optional API key. PineGoban appends `/chat/completions` and sends the board to that service. To persist settings, copy [`.env.example`](.env.example) to `.env`, set `QWEN_URL`, `QWEN_MODEL` and optionally `QWEN_KEY`, then restart.

### KataGo

On Windows x64 the launcher installs CPU KataGo under `engine/auto/`. You can also run `npm run install:katago` independently. The installer checks SHA-256 digests and tests a 9×9 position before using a downloaded engine. It tries AVX2 first and falls back to standard Eigen if the test fails.

For other platforms or a custom installation, download a [KataGo build](https://github.com/lightvector/KataGo/releases) for your platform and a compatible [network file](https://katagotraining.org/networks/). Keep the `.bin.gz` file compressed and retain [the analysis configuration](engine/room.cfg).

- On Windows, place `katago.exe` with its accompanying libraries in `engine/` and save the network as `engine/model.bin.gz`.
- On any platform, you can set `KATAGO_PATH` and `KATAGO_MODEL` to absolute paths in `.env` and restart the server.

Choose **人机 · KataGo** to play the engine or **形势分析** to analyze a position. For an agent match, enable **KataGo 逐手分析** at setup to record win rates and score changes for the match report.

## Replay and scoring

Click a move to replay it without pausing the live game. Choose **返回直播** to catch up. Starting a new game archives the previous one if it has moves. Open **历史对局** to revisit a game and **导出棋谱** to export the full SGF with available comments.

Boards are 9×9, 13×13 or 19×19. Black starts and White gets 7.5 komi. Two consecutive passes trigger area scoring. Capture dead stones before passing, as the server counts all stones left on the board.

## Local data and tests

One server hosts one active game. The web administration interface has no login. Keep it on a trusted machine and never expose it to the public internet. Keep `data/`, `.env` and MCP configurations containing tokens private.

Run `npm test` to check the game rules and MCP match flow. The [Chinese guide](docs/guide.md) covers tool parameters, player stats, credential rotation and SSH forwarding.

### Project structure

```text
src/        Server, Go rules, MCP and KataGo integration
public/     Web entry point and static assets in js/, css/ and images/
scripts/    Windows launcher, dependency setup and KataGo installer
tests/      Game rules and match integration tests
engine/     KataGo configuration and locally installed engine
docs/       User guide and screenshots
data/       Local runtime data, excluded from Git
.runtime/   Optional portable Node.js, excluded from Git
```

## License

PineGoban's original code and documentation are available under the [MIT License](LICENSE). Third-party dependencies, [KataGo](https://github.com/lightvector/KataGo/blob/master/LICENSE) and [neural network weights](https://katagotraining.org/network_license/) retain their own licenses.
