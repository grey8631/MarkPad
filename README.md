# MarkPad

> **Notepad++ 的轻量快速 × Typora 的所见即所得**  
> Lightweight Notepad++ & Typora hybrid desktop editor built with Tauri 2 + WebView2.

![Tauri 2](https://img.shields.io/badge/Tauri-2.x-24C8DB?logo=tauri&logoColor=white)
![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![CodeMirror 6](https://img.shields.io/badge/CodeMirror-6-D30707)
![Milkdown](https://img.shields.io/badge/Milkdown-Crepe-4B5563)
![Windows Binary](https://img.shields.io/badge/Windows-~7.7%20MB-0078D6?logo=windows&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)
![Built with Gemini 4 Neon](https://img.shields.io/badge/Built%20with-Google%20Antigravity%20%7C%20Gemini%204%20Neon-4285F4?logo=google&logoColor=white)

**MarkPad** 是一款面向 Windows 的轻量级桌面文本与 Markdown 编辑器。它融合了 **Notepad++ 风格的代码/纯文本编辑能力**（多标签页、语法高亮、正则查找替换、编码识别与转换、大文件分块查看）和 **Typora 风格的所见即所得 Markdown 体验**（即时渲染、分栏实时同步、大纲跳转），单文件 Release 产物仅约 **7.69 MB**。

---

## 核心特性 / Features

### 1. 三模式无缝切换（`Ctrl+/`）
- **即时渲染模式（WYSIWYG）**：基于 `@milkdown/crepe` 实现类似 Typora 的所见即所得编辑体验，支持标题、列表、表格、任务清单、代码块、`/` 快捷命令，以及 KaTeX 数学公式与 Mermaid 图表。
- **左右分栏预览（Split）**：左侧 CodeMirror 6 源码编辑，右侧 `markdown-it` + `highlight.js` 实时渲染，支持可拖拽分栏比例与双向滚动同步。
- **纯源码 / 记事本模式（Source）**：打开 `.txt`、`.c`、`.h`、`.cpp`、`.log` 等非 Markdown 文件时自动进入该模式，专注于高速代码与文本编辑。

### 2. Notepad++ 级代码与文本编辑
- **多标签页管理**：支持新建/关闭标签页、鼠标中键关闭、未保存状态提示、拖拽文件进窗口直接打开、命令行参数启动（`markpad.exe path\to\file.md`）。
- **语法高亮与编辑增强**：内置行号、当前行高亮、代码折叠、括号匹配与自动补全、自动换行开关（`Alt+Z`）、亮色/暗色双主题切换。
- **13 种语言支持**：`Markdown`、`Plain Text`、`C`、`C++`、`JavaScript`、`TypeScript`、`Python`、`Rust`、`JSON`、`HTML`、`CSS`、`XML`、`SQL`（右下角状态栏可随时切换）。

### 3. 智能编码检测与转换
- 基于 Rust `encoding_rs` 与 `chardetng` 自动识别 **`UTF-8`**、**`UTF-8 BOM`**、**`GBK / GB2312 / GB18030`**、**`UTF-16LE`**、**`UTF-16BE`**、**`WINDOWS-1252`**、**`SHIFT_JIS`**。
- 针对中文工程文件（如 Keil / STM32 `.c`/`.h` 及老旧 Windows `.txt`）优化 GBK 检测准确率，减少中文注释乱码。
- 点击右下角状态栏编码菜单即可选择 **「以该编码重新打开」** 或 **「转换为该编码保存」**；换行符支持 **`CRLF` / `LF`** 自动检测与保存保留。
- 原生实现 UTF-16LE/BE 编码写入（附带 BOM），避免常见编码库回退 UTF-8 的问题。

### 4. 正则查找与替换（`Ctrl+F` / `Ctrl+H`）
- 浮动式紧凑查找替换栏，支持 **区分大小写（`Aa`）**、**全词匹配（`W`）**、**正则表达式（`.*`）**、上下跳转、单处替换与全部替换。
- 源码/分栏模式下直接驱动 CodeMirror 6 检索引擎；即时渲染模式下基于 Markdown 原文统计并支持批量替换；大文件模式下自动切换为 Rust 原生流式全文正则搜索。

### 5. 大文件优化（> 10 MB）
- 超过 **10 MB** 的文件自动进入 **分块只读模式**，每次按 **512 KB** 读取并向前回退对齐换行符边界，避免截断 UTF-8/GBK 多字节字符或卡死界面。
- 支持「上一块 / 下一块 / 追加加载」浏览，配合 Rust `BufReader` + `regex` 流式全文搜索，点击结果可直接跳到对应行附近。
- 超过 **512 KB** 的 Markdown 文件会默认以源码模式打开，保持输入流畅（仍可手动切换至即时渲染）。

### 6. 侧边栏（`Ctrl+B`）
- **工作区文件树**：打开文件夹后按需延迟加载目录内容，目录优先、不区分大小写排序。
- **实时 Markdown 大纲（TOC）**：自动提取标题层级并跳过代码块内的 `#`，点击大纲条目即可在即时渲染、分栏预览和源码模式下平滑跳转。

---

## 轻量对比 / Benchmark Overview

| 对比项 | MarkPad（当前版本） | 原版 Notepad++（纯 C++） | Typora / VS Code（Electron） |
| :--- | :--- | :--- | :--- |
| **程序体积** | **7.69 MB**（单文件 `.exe`） | ~15 MB | ~80–150 MB |
| **实际内存** | 主进程 ~29 MB + WebView2 子进程，**合计约 80–180 MB** | ~15–30 MB | ~200–500 MB+ |
| **冷启动速度** | 快（约 0.5–1 秒） | 极快 | 较慢（1–3 秒） |

> 注：MarkPad 复用 Windows 系统内置的 Edge WebView2 内核，因此无需打包 Chromium 运行时，在保持远低于 Electron 应用体积与内存占用的同时，获得完整的所见即所得 Markdown 排版能力。

---

## 快捷键一览 / Keyboard Shortcuts

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl+N` | 新建标签页 |
| `Ctrl+O` | 打开文件（支持多选） |
| `Ctrl+Shift+O` | 打开工作区文件夹 |
| `Ctrl+S` | 保存 |
| `Ctrl+Shift+S` | 另存为 |
| `Ctrl+W` | 关闭当前标签页 |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | 切换上一个 / 下一个标签页 |
| `Ctrl+/` | 循环切换编辑模式（即时渲染 → 分栏 → 源码） |
| `Ctrl+F` | 打开查找栏 |
| `Ctrl+H` | 打开查找与替换栏 |
| `Ctrl+B` | 显示 / 隐藏左侧边栏 |
| `Alt+Z` | 切换自动换行 |
| `Esc` | 关闭查找替换栏 |

---

## 技术栈与目录结构 / Tech Stack & Structure

- **桌面壳与后端**：Tauri 2、Rust、`encoding_rs`、`chardetng`、`regex`、`tauri-plugin-dialog`
- **前端界面**：React 18、TypeScript、Vite、`lucide-react`
- **编辑器双引擎**：
  - 源码/代码模式：CodeMirror 6（含多语言包与搜索模块）
  - 即时渲染模式：`@milkdown/crepe`
  - 分栏预览引擎：`markdown-it` + `highlight.js`

```text
MarkPad/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx                     # 多标签页、快捷键、拖拽打开与全局状态协调
│   ├── types/editor.ts             # 文档、编码、模式与搜索类型定义
│   ├── utils/
│   │   ├── language.ts             # 扩展名识别与 CodeMirror 语言映射
│   │   └── markdown.ts             # markdown-it 渲染与大纲提取
│   ├── components/
│   │   ├── CodeEditor.tsx          # CodeMirror 6 源码编辑器封装
│   │   ├── WysiwygEditor.tsx       # Milkdown Crepe 即时渲染编辑器封装
│   │   ├── SplitView.tsx           # 可拖拽分栏与滚动同步预览
│   │   ├── FindReplaceBar.tsx      # 浮动正则查找替换与大文件搜索结果列表
│   │   ├── Sidebar.tsx             # 工作区文件树与实时 Markdown 大纲
│   │   ├── TabBar.tsx              # 多标签页栏
│   │   ├── Toolbar.tsx             # 顶部工具栏与三模式切换器
│   │   ├── LargeFileBanner.tsx     # 大文件分块导航提示条
│   │   └── StatusBar.tsx           # 行列信息、编码切换/转换、CRLF/LF 与语言菜单
│   └── styles/
│       ├── app.css                 # 亮色/暗色主题变量与桌面 UI 样式
│       └── markdown.css            # Markdown 排版与 highlight.js 高亮样式
└── src-tauri/
    ├── Cargo.toml                  # 含 Release 体积优化（LTO / opt-level = "s" / strip）
    ├── tauri.conf.json
    ├── build.rs
    ├── capabilities/default.json
    ├── icons/
    └── src/
        ├── main.rs
        ├── lib.rs                  # Tauri 命令注册
        └── file_ops.rs             # 编码识别/转换、分块读取、流式正则搜索与单元测试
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

# 2. 运行 Rust 单元测试（编码往返、换行符、分块对齐、正则搜索）
cd src-tauri && cargo test && cd ..

# 3. 前端类型检查与生产构建
npm run build

# 4. 启动桌面端开发调试
npm run tauri dev

# 5. 编译单文件 Release 可执行程序（不打包安装器）
npx tauri build --no-bundle
```

构建完成后，单文件可执行程序位于：`src-tauri/target/release/markpad.exe`。

> Windows PowerShell 提示：若执行策略阻止了 `npm.ps1` / `npx.ps1`，可直接改用 `npm.cmd` 和 `npx.cmd`。

---

## 后续计划 / Roadmap

- [ ] 会话与未保存草稿自动恢复（类似 Notepad++ 关闭后重新打开仍在）
- [ ] 跨文件全文搜索（Find in Files）
- [ ] 导出为 PDF / 独立 HTML
- [ ] Windows 右键菜单与 `.md` 默认关联集成
- [ ] 更多编辑器主题与字体设置
- [ ] 大文件流式直接编辑与另存

---

## 开发说明 / Built With AI

本项目在 **Google Antigravity** 中由 **Gemini 4 Neon（High）** 协作完成需求规划、Rust 后端与 React/TypeScript 前端开发、单元测试及打包发布。

---

## 开源协议 / License

本项目采用 [MIT License](./LICENSE) 协议开源。
