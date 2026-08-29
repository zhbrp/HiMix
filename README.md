# HiMix — 功能完善的数字音频工作站 (DAW)

基于 Electron + React + TypeScript + Web Audio API 的桌面 DAW，中文界面、深色主题。

## 功能特性

- **多轨编排**：音频轨 + MIDI 轨混排，小节/拍标尺、播放头、时间/纵向缩放、网格吸附
- **剪辑编辑**：选中 / 移动（跨轨）/ 边缘裁剪 / 播放头分割 / 复制 / 剪切 / 粘贴 / 克隆 / 删除
- **音频剪辑**：导入（对话框或拖放）、波形显示、剪辑增益、淡入淡出
- **MIDI 编辑**：钢琴卷帘（画笔 / 选择 / 擦除、拖动、边缘改时长、力度编辑、框选、量化）
- **自动化包络轨道**：音量 / 声像 / 效果器参数曲线，画笔绘制、节点拖拽、Ctrl+点击删除、双击添加；播放时按曲线插值；「写入」模式播放中拖动推子自动记录
- **虚拟乐器**：复音振荡器合成器（双振荡器 + ADSR + 滤波包络，含预设）
- **录音**：麦克风录音生成音频剪辑、硬件 MIDI 输入录制（可用时）
- **混音台**：每轨音量推子（dB 刻度）/ 声像 / 静音 / 独奏 / 录音预备 / 实时电平表 / 主输出
- **效果器链**：三段 EQ、压缩器、延迟、混响（程序化脉冲响应）、失真、滤波器（可旁通、调参、湿干混合、排序）
- **工程管理**：新建 / 打开 / 保存 / 另存为（`.himix` 工程文件 + assets 目录）、自动保存与崩溃恢复
- **导出**：离线渲染为 16 位 WAV
- **撤销 / 重做**（Ctrl+Z / Ctrl+Shift+Z）+ 常用快捷键

## 开发

```bash
pnpm install        # 安装依赖（electron 二进制较大，可设置 ELECTRON_MIRROR 加速）
pnpm dev            # 启动开发模式（electron-vite，渲染进程 HMR）
pnpm test           # 运行单元测试（Vitest）
pnpm typecheck      # TypeScript 类型检查
```

## 打包

```bash
pnpm dist           # 构建并产出 NSIS 安装包 + portable 版（release/ 目录）
```

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| 空格 | 播放 / 暂停 |
| Ctrl+S / Ctrl+Shift+S | 保存 / 另存为 |
| Ctrl+O / Ctrl+N / Ctrl+E | 打开 / 新建 / 导出 |
| Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y | 撤销 / 重做 |
| Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+D | 复制 / 粘贴 / 剪切 / 克隆 |
| S | 在播放头处分割 |
| Delete | 删除选中剪辑 |
| Ctrl+A | 全选剪辑 |
| + / - | 时间轴缩放 |
| Ctrl+滚轮 | 时间轴缩放 |
| Home | 回到起点 |

## 工程文件格式

`.himix` 为 JSON 文件，音频资产存放在同目录 `assets/` 下；未保存工程的资产暂存于系统用户数据目录，保存时自动复制到工程目录。

## 说明

- 导出目前仅支持 WAV（Chromium 无免费 MP3 编码）。
- 硬件 MIDI 输入为可选增强，设备不可用时自动隐藏相关入口。
- 目标平台 Windows（electron-builder 配置为 NSIS + portable）。
