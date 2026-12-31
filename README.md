# MarkPad

> **轻量级代码记事本 × 所见即所得 Markdown 编辑器**  
> Lightweight desktop text, code & WYSIWYG Markdown editor built with Tauri 2 + WebView2.

[![Latest Release](https://img.shields.io/github/v/release/grey8631/MarkPad?label=Release&color=2563EB)](https://github.com/grey8631/MarkPad/releases/latest)
![Tauri 2](https://img.shields.io/badge/Tauri-2.x-24C8DB?logo=tauri&logoColor=white)
![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![CodeMirror 6](https://img.shields.io/badge/CodeMirror-6-D30707)
![Milkdown](https://img.shields.io/badge/Milkdown-Crepe-4B5563)
![Windows Binary](https://img.shields.io/badge/Windows-~8%20MB-0078D6?logo=windows&logoColor=white)
![License](https://img.shields.io/badge/License-MITNC--1.0%20(MIT%20%2B%20NO%20CLAUDE)-E11D48)
![Built with Gemini 4 Neon](https://img.shields.io/badge/Built%20with-Google%20Antigravity%20%7C%20Gemini%204%20Neon-4285F4?logo=google&logoColor=white)

**MarkPad** 是一款面向 Windows 的轻量级桌面文本、代码与 Markdown 编辑器。它融合了 **高效的代码/纯文本记事本能力**（多标签页、20 种语言高亮、跨文件正则搜索与替换、编码识别转换、Diff 对比、宏录制、会话草稿恢复）和 **流畅的所见即所得 Markdown 写作体验**（即时渲染、行锚点精确同步分栏、粘贴截图自动存图、导出 HTML/PDF）。程序界面会**自动根据当前文件格式动态显隐功能**，单文件仅约 **8 MB**。

---

## 下载与安装 / Download

普通用户 **无需安装 Rust、Node.js 或任何开发环境**，直接前往 Releases 页面下载即可使用：

**[前往 GitHub Releases 下载最新版本 (v0.3.0)](https://github.com/grey8631/MarkPad/releases/latest)**

| 版本 | 文件名 | 说明 |
| :--- | :--- | :--- |
| **Windows 安装版（推荐）** | `MarkPad_0.3.0_x64-setup.exe` | 标准安装向导（简体中文 / English），支持自定义安装路径、桌面与开始菜单快捷方式、自带卸载项，无需管理员权限 |
| **绿色便携版** | `MarkPad_0.3.0_x64-portable.exe` | 单文件免安装（约 8 MB），拷到任意目录双击即可运行；会话与设置保存在同级 `markpad_data\` 文件夹 |

### 运行环境与首次启动提示
- 支持 **Windows 10 / 11**（复用系统内置 **Microsoft Edge WebView2**）。
- 由于个人开源项目未购买商业代码签名证书，首次运行可能触发 Windows SmartScreen 安全提示：点击 **「更多信息」→「仍要运行」** 即可正常打开。
- 安装或启动后，可在软件内 **「设置 (`Ctrl+,`) → 系统集成」** 一键开启：
  - 资源管理器右键菜单「用 MarkPad 打开」
  - 当前用户 `.md` / `.txt` 文件关联（仅写入 `HKCU\Software\Classes`，无需管理员权限，随时可关闭恢复）

---

## 核心特性 / Features

### 1. 按文件格式自动适配界面
- **纯文本 / 代码文件**：自动隐藏 Markdown 模式切换器、大纲标签页与排版栏，保持极致干净的记事本体验。
- **Markdown 文件**：自动启用三模式切换、侧边栏大纲、快捷排版栏与本地图片渲染。
- **工具栏一键向上隐藏**：点击菜单栏最右侧的 `^` / `v` 按钮（或 `视图 → 显示工具栏`）可平滑折叠工具栏并记住状态。

### 2. Markdown 写作与导出
- **三模式无缝切换（`Ctrl+/`）**：
  - **即时渲染（WYSIWYG）**：基于 `@milkdown/crepe`，支持标题、列表、表格、任务清单、代码块、`/` 快捷命令、KaTeX 公式与 Mermaid 图表。
  - **左右分栏预览（Split）**：左侧 CodeMirror 6 源码编辑，右侧 `markdown-it` + `highlight.js` 实时渲染，基于 `data-line` 锚点精确双向同步滚动，且右侧任务清单 `- [ ]` 可直接点击勾选回写源码。
  - **纯源码模式（Source）**：配套快捷排版栏（`H1~H3`、粗体、斜体、删除线、代码块、引用、列表、表格、链接、分割线）及快捷键。
- **粘贴截图自动存图 & 本地相对路径渲染**：截图后直接 `Ctrl+V`，自动保存至文档同级 `assets/img_xxx.png` 并插入相对路径；开启 Tauri `assetProtocol` 正确显示本地图片。
- **YAML Front Matter 卡片**：文档开头的 `---` 元数据自动美化展示为键值卡片。
- **导出独立 HTML / 导出 PDF 与打印（`Ctrl+P`）**：可导出自带排版样式、代码高亮和 **base64 内嵌本地图片** 的离线 `.html` 文件，或干净打印 / 导出 PDF。
- **专注模式 & 打字机模式**：淡化非当前行/段落，编辑时当前行自动保持垂直居中。

### 3. 经典代码与纯文本记事本能力
- **顶部经典菜单栏 & 多标签页**：`文件 / 编辑 / 搜索 / 视图 / 编码`，支持标签页拖拽排序、中键关闭、批量关闭与右键菜单（右侧对照分屏、差异对比、复制路径、在资源管理器中显示）。
- **单实例多标签 & 外部文件修改监听**：连续双击多个文件自动归入同一窗口；文件被外部程序修改时自动弹出横幅提醒「重新加载 / 忽略」。
- **双文件差异对比（Diff）& 双文档分屏**：逐行红绿高亮对比两个标签页或外部文件，支持交换左右与同步滚动。
- **20 种语言高亮 & 缩进控制**：内置 `Markdown`、`Plain Text`、`C`、`C++`、`JavaScript`、`TypeScript`、`Python`、`Rust`、`JSON`、`YAML`、`TOML`、`INI/Conf`、`HTML`、`CSS`、`XML`、`SQL`、`Shell/Bash`、`PowerShell`、`CMake/Make`、`Diff/Patch`；状态栏支持 **Tab 宽度（2/4/8）**、空格/Tab 切换与一键缩进互转。
- **高频编辑增强**：`Ctrl+G` 跳转行、`Ctrl+D` 复制行、`Ctrl+Shift+K` 删除行、`Alt+↑/↓` 移动行、排序、去重、去空行、去行尾空格、大小写转换、`Ctrl+Q` 切换注释、显示空白字符、`F2` 行书签、`Alt+J` / `Ctrl+Shift+L` 多光标、宏录制与回放、窗口置顶、`Ctrl+滚轮` 缩放。

### 4. 智能编码、跨文件搜索替换与大文件优化
- **编码自动识别与转换**：支持 `UTF-8`、`UTF-8 BOM`、`GBK / GB2312 / GB18030`、`UTF-16LE`、`UTF-16BE`、`WINDOWS-1252`、`SHIFT_JIS`，兼容 Keil/STM32 中文工程文件；原生实现 UTF-16LE/BE 带 BOM 写入，支持 `CRLF` / `LF` 保留与切换。
- **跨文件搜索与批量替换（`Ctrl+Shift+F`）**：Rust 原生高速目录检索与替换，支持后缀过滤（如 `*.c;*.h;*.md`）与正则表达式，**替换时严格保留原文件编码与换行符**。
- **10 MB+ 大文件优化**：超过 10 MB 自动切换 512 KB 按行边界分块只读模式，支持 Rust 原生流式全文正则搜索。

### 5. 会话自动恢复 & 5 套预设主题
- **便携会话持久化**：自动保存并恢复所有标签页、未保存草稿、书签、最近文件与外观设置到程序同级 `markpad_data\session.json`（不占用 C 盘）。
- **可视化设置面板（`Ctrl+,`）**：内置 `浅色纸张`、`暖黄护眼`、`Solarized 浅`、`深空暗色`、`One Dark` 5 套主题，可自定义代码字体、正文字体、字号、行高与正文宽度。

---

## 轻量对比 / Benchmark Overview

| 对比项 | MarkPad v0.3.0 | 原生 C++ 纯文本编辑器 | 常见 Electron 架构编辑器 |
| :--- | :--- | :--- | :--- |
| **程序体积** | **~8 MB**（单文件 / 安装包更小） | ~15 MB | ~80–150 MB |
| **实际内存** | 主进程 ~29 MB + WebView2 子进程，**合计约 80–180 MB** | ~15–30 MB | ~200–500 MB+ |
| **冷启动速度** | 快（约 0.5–1 秒） | 极快 | 较慢（1–3 秒） |

---

## 快捷键一览 / Keyboard Shortcuts

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl+N` / `Ctrl+Shift+N` | 新建纯文本 / 新建 Markdown 文档 |
| `Ctrl+O` / `Ctrl+Shift+O` | 打开文件 / 打开工作区文件夹 |
| `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+Shift+Alt+S` | 保存 / 另存为 / 全部保存 |
| `Ctrl+W` / `Ctrl+Tab` | 关闭当前标签 / 切换标签 |
| `Ctrl+/` | 循环切换 Markdown 编辑模式（即时渲染 → 分栏 → 源码） |
| `Ctrl+F` / `Ctrl+H` / `Ctrl+Shift+F` | 查找 / 替换 / 跨文件搜索与替换 |
| `Ctrl+G` | 跳转到指定行 |
| `Ctrl+D` / `Ctrl+Shift+K` | 复制当前行 / 删除当前行 |
| `Alt+↑` / `Alt+↓` | 上移 / 下移当前行 |
| `Alt+J` / `Ctrl+Shift+L` | 多光标选中下一个 / 所有相同词 |
| `Ctrl+Shift+U` / `Ctrl+U` | 转为全大写 / 转为全小写 |
| `Ctrl+Q` | 切换行注释（代码文件） |
| `Ctrl+F2` / `F2` / `Shift+F2` | 切换 / 下一个 / 上一个书签 |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+K` / `Ctrl+1~3` | Markdown 粗体 / 斜体 / 链接 / 标题（源码与分栏模式） |
| `Ctrl+\` | 显示 / 隐藏侧边栏（非 Markdown 文件下 `Ctrl+B` 也可用） |
| `Ctrl+,` / `Ctrl+P` | 打开设置 / 导出 PDF 或打印 |
| `Alt+Z` | 切换自动换行 |
| `Ctrl+滚轮` / `Ctrl+±` / `Ctrl+0` | 字体放大 / 缩小 / 重置为 100% |

---

## 技术栈与目录结构 / Tech Stack & Structure

- **桌面壳与后端**：Tauri 2（`protocol-asset`、`single-instance`、`dialog`）、Rust、`encoding_rs`、`chardetng`、`regex`、`base64`、`winreg`
- **前端界面**：React 18、TypeScript、Vite、`lucide-react`、`diff`
- **编辑器双引擎**：
  - 源码/代码模式：CodeMirror 6（含 `@codemirror/legacy-modes` 共 20 种语言）
  - 即时渲染模式：`@milkdown/crepe`
  - 分栏预览与导出：`markdown-it` + `highlight.js`

```text
MarkPad/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx                     # 全局状态、单实例、外部修改监听、快捷键与打印
│   ├── types/editor.ts             # 文档、主题、设置、宏与 IPC 类型定义
│   ├── utils/
│   │   ├── language.ts             # 20 种语言识别与 CodeMirror 映射
│   │   ├── markdown.ts             # Front Matter、本地图片映射、可交互任务清单、独立 HTML 导出
│   │   └── textOps.ts              # 排序、去重、大小写、缩进互转与文档统计
│   ├── components/
│   │   ├── MenuBar.tsx             # 经典五栏菜单与工具栏一键折叠按钮
│   │   ├── Toolbar.tsx             # 自适应工具栏（按文件格式动态显隐）
│   │   ├── MarkdownFormatBar.tsx   # Markdown 快捷排版栏
│   │   ├── TabBar.tsx              # 可拖拽排序标签页与右键菜单
│   │   ├── Sidebar.tsx             # 文件树、跨文件搜索与批量替换、Markdown 大纲
│   │   ├── CodeEditor.tsx          # CodeMirror 6（书签、空白字符、多光标、宏、粘贴存图）
│   │   ├── WysiwygEditor.tsx       # Milkdown Crepe 即时渲染（本地图片与上传存图）
│   │   ├── SplitView.tsx           # 行锚点精确同步分栏与任务勾选回写
│   │   ├── DiffView.tsx            # 双文件逐行差异对比视图
│   │   ├── FindReplaceBar.tsx      # 浮动正则查找替换与大文件流式搜索结果
│   │   ├── GoToLineModal.tsx       # 跳转行弹窗
│   │   ├── SettingsModal.tsx       # 5 套主题、排版设置与 Windows 系统集成
│   │   ├── StatsModal.tsx          # 文档统计详情
│   │   ├── LargeFileBanner.tsx     # 大文件分块导航条
│   │   └── StatusBar.tsx           # 动态状态栏（缩进、缩放、编码、换行符、语言）
│   └── styles/
│       ├── app.css                 # 5 套主题变量、组件与打印样式
│       └── markdown.css            # Markdown 排版、Front Matter 与高亮样式
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json             # 含 assetProtocol 与 NSIS 中文/英文安装配置
    ├── build.rs
    ├── capabilities/default.json
    ├── icons/
    └── src/
        ├── main.rs
        ├── lib.rs                  # 单实例插件与全部 Tauri 命令注册
        ├── file_ops.rs             # 编码识别/转换、分块读取、跨文件搜索替换、图片保存与单元测试
        ├── session.rs              # 便携会话与未保存草稿原子读写
        └── windows_integration.rs  # 免管理员权限右键菜单与 .md/.txt 文件关联
```

---

## 本地开发与构建 / Build from Source

### 环境要求
- Windows 10/11（系统内置 **Microsoft Edge WebView2**）
- **Node.js LTS**
- **Rust（`stable-x86_64-pc-windows-msvc`）**
- **Visual Studio 2022 Build Tools**（勾选「使用 C++ 的桌面开发」工作负载）

### 常用命令

```bash
# 1. 安装前端依赖
npm install

# 2. 运行 Rust 单元测试（共 10 项）
cd src-tauri && cargo test && cd ..

# 3. 前端类型检查与生产构建
npm run build

# 4. 启动桌面端开发调试
npm run tauri dev

# 5. 编译绿色便携单文件
npx tauri build --no-bundle

# 6. 编译 Windows NSIS 安装包
npx tauri build --bundles nsis
```

---

## 后续计划 / Roadmap

- [ ] 大文件流式直接编辑与另存
- [ ] 自定义快捷键配置
- [ ] 可选插件与自定义 CSS 主题导入
- [ ] macOS / Linux 跨平台构建

---

## 开发说明 / Built With AI

本项目在 **Google Antigravity** 中由 **Gemini 4 Neon（High）** 协作完成需求规划、Rust 后端与 React/TypeScript 前端开发、单元测试及打包发布。

---

## 开源协议 / License

本项目采用 **[MIT + NO CLAUDE License (MITNC-1.0)](./LICENSE)**（`LicenseRef-MITNC-1.0`）协议发布：对除 Anthropic 及其关联方以外的所有个人与组织授予标准 MIT 权限。
