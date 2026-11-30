<p align="center">
  <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Tauri-2-FFC131?style=flat-square&logo=tauri&logoColor=white" alt="Tauri 2" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React 19" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://www.sqlite.org/"><img src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" /></a>
  <img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="License MIT" />
</p>

<h1 align="center">TimeQuest</h1>

<p align="center">
  <strong>TimeQuest — 专为自学打造的全息时间与目标管理神器。本地优先，无账号，数据全在本地。</strong>
</p>

<p align="center">
  目标倒计时 · 自习推进器<br />
  当前版本 <strong>4.1.0</strong>
</p>

## 效果预览

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/dashboard.png" alt="看板：宏观倒计时与冲刺航线" width="100%" />
      <br />
      <strong>看板</strong>
      <br />
      宏观倒计时与冲刺航线。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/today.png" alt="今日：动态时间轴与专注状态" width="100%" />
      <br />
      <strong>今日</strong>
      <br />
      动态时间轴与专注状态。
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/scores.png" alt="成绩：历次成绩与目标线对比" width="100%" />
      <br />
      <strong>成绩</strong>
      <br />
      历次成绩与目标线对比。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/stats.png" alt="统计：计划与实际达成率" width="100%" />
      <br />
      <strong>统计</strong>
      <br />
      计划与实际达成率统计。
    </td>
  </tr>
</table>

## 核心特性

- 🎯 **三层时间透视**：宏观目标天/周/月，中观今日待学时长，微观当前场次倒计时。
- 📚 **教材一键导入**：内置人教版/统编版全科目录，秒级生成学习任务矩阵。
- 🍅 **沉浸式专注**：桌面级番茄钟、白噪音、防休眠。
- 📈 **成绩追踪**：录入历次考试，可视化与目标分数的差距。
- 🗺️ **游戏化反馈**：XP 连击、微观点阵、冲刺航线。
- 🔍 **考点精细穿透**：按教材节一键勾选标准考点，也可手动补上自定义考点。
- 📌 **桌面悬浮窗**：常驻桌面的目标倒计时与当前任务。

## 快速开始

### 下载安装

v4.1.0 尚未发布。发布后将在 [v4.1.0 Release](https://github.com/Ximencuishui/TimeQuest/releases/tag/v4.1.0) 提供 MSI 与 NSIS EXE，并附带 `SHA256SUMS.txt` 校验文件。本项目为开源软件，不配置代码签名证书，安装包会明确标注“未签名”；下载后请核对 SHA-256，Windows 可能显示 SmartScreen 提示。

Windows 11 与 Win10 1803+ 已内置 WebView2；更早或未安装的机器，安装时需要联网下载 WebView2 引导程序。应用核心功能本地运行；下载教材、知识图谱或 WebView2 时会联网。数据写在本机 `timequest.db`，不注册账号。

### 本地开发

需要 Node.js 24.16.0、[pnpm](https://pnpm.io/) 9.14.0、Rust 1.96.0。Windows 上还需要 MSVC 构建工具。

```bash
pnpm install
pnpm tauri dev
```

只看界面、不启桌面壳：

```bash
pnpm dev
```

打包安装程序：

```bash
pnpm tauri build
```

产物在 `src-tauri/target/release/bundle/`。

## 已知限制

- 当前版本不含自动更新与代码签名，请只从本项目的 Release 页获取安装包。
- 启动时会在应用数据目录 `backups/` 保留最近 7 份一致性数据库快照；导入前在数据库旁保留最近 7 份 `timequest.bak-*.db`。
- SQLite 自动备份未加密，可能包含插件 token；请勿分享应用数据目录、`backups/` 或 `timequest.bak-*.db`。
- JSON 备份不包含插件密钥；导入时保留本机已保存的 token，并忽略旧备份里夹带的 token。
- 暂不支持多端同步与国际化，详见 `PRD.md` 的范围外项。

## 技术栈

界面是 React 19 与 TypeScript，桌面壳是 Tauri 2，业务事务在 Rust 里完成，状态落在单个 SQLite 文件。React 不直接打开数据库，读写都经过 Tauri command，完成、改期和部分完成放在同一事务里。安装包只带系统 WebView，不必捆一套浏览器。进度、经验和备份都留在本机，导出是一份 JSON，不经过账号或云端。
