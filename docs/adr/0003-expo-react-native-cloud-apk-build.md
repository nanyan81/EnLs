# React Native (Expo) with Expo EAS Cloud APK Build

使用 React Native（Expo）+ TypeScript 构建 Android 应用，并通过 **Expo EAS Build** 在云端直接产出可安装的 APK。本机已具备 Node/pnpm/Git 但未安装 JDK、Android SDK 与 Flutter；采用 Expo + EAS 既能直接使用现有前端工具链开发、获得原生 SQLite 与系统 TTS 能力，又能零本地 Android SDK 配置，一条命令云端出包扫码装机。

## Considered Options
- **GitHub Actions 云端构建**：不依赖 Expo 账号，但需推送仓库并手动下载 Artifact，体验不如 EAS 扫码安装直接。
- **本地安装 JDK + Android SDK（Kotlin / Flutter / Capacitor）**：完全不依赖云端构建服务，但环境搭建成本高，拖慢个人首版落地。
