# Extensible Voice Source with Local Audio Cache

朗读架构采用“系统离线 TTS 兜底 + 可扩展外部音源（自定义 BYOK OpenAI 兼容 `/v1/audio/speech` 端点或预生成开源音频包）+ 设备本地音频缓存”的分层设计，而不是在 APK 内直接打包重型本地神经网络 TTS 模型（如 Sherpa-ONNX / Piper）。这样既保持 APK 体积轻量、零配置离线可用，又能让作者或开源用户按需接入自己制作/托管的定制音色，且播过的音频自动落盘供离线复播。

## Considered Options
- **APK 内置本地神经网络 TTS（ONNX/Piper）**：完全脱离外部音源，但需引入原生 C++ 推理库且 APK 体积会增加数十至上百 MB，定制克隆音色自由度低。
- **仅使用 Android 系统 TTS**：最简单，但无法支持用户自制或开源的高拟真定制音色。

## Consequences
- 自定义 TTS 端点的 API Key 仅保存在设备本地安全存储（SecureStore）中，且不随 JSON 备份导出。
- 断网、未配置自定义音源或远端请求失败时，必须无感回退至系统离线 TTS，不得阻塞复习。
