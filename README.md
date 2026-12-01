# EnLS

离线优先的英德双语间隔重复（FSRS）Android 学习应用，支持德语 `der/die/das` 三色速选、系统离线发音、UTF-8 CSV/JSON 批量导入与可选自带 Key（BYOK）的 AI 辅助。

> Offline-first Android app for learning English & German with FSRS spaced repetition, color-coded `der/die/das` drills, native TTS, and optional BYOK AI.

## 核心特性（v1）

- **英德独立双轨（`Language Track`）**：英语与德语完全隔离，顶部一键切换，各自独立维护 `Deck`（牌组）、`Entry`（词条）与 `Review Queue`（复习队列），中文界面与中文释义为主。
- **1:1 FSRS 间隔重复调度**：内置开源 [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 算法，每个词条维护单一进度，4 档自评（重来 / 困难 / 良好 / 简单）自动计算最优复习间隔，支持 `Again` 当次会话重入。
- **德语专项单手交互**：
  - 默认单手速刷：德语名词正面自动隐藏冠词，底部提供 `der`（蓝）/ `die`（红）/ `das`（绿）三色大按钮，单手点选即揭晓对错与复数/例句；
  - 可选拼写/默写模式：随时切换，德语空间自动附带 `ä/ö/ü/ß`（含大写）快捷按键条。
- **开箱即用 + 自由扩展**：
  - 首次启动内置约 40 条德语 A1 核心词（覆盖 `der/die/das` 名词与不规则动词三态）及 40 条英语高频词；
  - 支持首页悬浮「+ 速记」随手录入、按关键字 / `Deck` / `Tag` 检索筛选，以及宽松格式 UTF-8 CSV / JSON 批量导入。
- **纯离线发音 + 可选 BYOK AI**：
  - 调用 Android 系统离线 TTS，按语言空间自动切换 `en-US` / `de-DE` 语音；
  - 可选配置个人 Gemini 或 OpenAI 兼容 API Key（仅存于设备本地 SecureStore），开启录入「AI 一键补全」与复习「AI 讲一下」；不配 Key 或断网时核心功能完整可用。
- **数据自主掌控**：全部数据存于本地 SQLite，设置页支持一键导出完整 JSON 备份（自动剔除 API Key）。

## 技术栈

- **框架**：React Native（Expo SDK 58）+ TypeScript
- **存储**：`expo-sqlite`（本地 SQLite）+ `expo-secure-store`（敏感凭证）
- **算法**：`ts-fsrs`（FSRS 间隔重复）
- **语音与文件**：`expo-speech`、`expo-document-picker`、`expo-file-system`、`expo-sharing`
- **构建**：Expo EAS Build（云端直接产出 Android APK，无需本地安装 Android Studio / JDK）
- **测试**：Jest + React Native Testing Library + Node 内置 `node:sqlite` 内存真实 SQLite 测试

## 本地开发与测试

需要 Node.js（推荐 Node 22+ / 24+，用于测试内置 `node:sqlite`）：

```bash
npm install
npx tsc --noEmit          # 类型检查
npm test -- --watchAll=false  # 运行全部领域与 UI 测试
npx expo start            # 启动开发服务器
```

## 云端构建 Android APK（Expo EAS Build）

无需在本机配置 JDK 或 Android SDK：

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build -p android --profile preview
```

构建完成后，终端和 Expo Dashboard 会提供 APK 下载链接与二维码，手机扫码即可直接安装。

## 领域文档与架构决策

- 领域术语表：[GLOSSARY.md](./GLOSSARY.md)
- 架构决策记录（ADR）：
  - [0001-one-to-one-entry-review-state.md](./docs/adr/0001-one-to-one-entry-review-state.md)
  - [0002-offline-first-local-apk-with-byok-ai.md](./docs/adr/0002-offline-first-local-apk-with-byok-ai.md)
  - [0003-expo-react-native-cloud-apk-build.md](./docs/adr/0003-expo-react-native-cloud-apk-build.md)
  - [0004-extensible-voice-source-and-local-audio-cache.md](./docs/adr/0004-extensible-voice-source-and-local-audio-cache.md)
- 路线图与需求 Spec：见 [GitHub Issues](https://github.com/nanyan81/EnLs/issues)

## License

MIT
