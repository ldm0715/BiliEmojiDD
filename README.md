<div align="center">

<img src="src/renderer/src/assets/logo.svg" width="104" height="104" alt="BiliEmojiDD" />

# BiliEmojiDD

**为 Windows 打造的 B 站表情包与收藏集桌面下载器**

[![Electron](https://img.shields.io/badge/Electron-45.7.0-2B7C88?style=flat-square&logo=electron&logoColor=9FEAF9)](https://www.electronjs.org/)
[![SmoothUI](https://img.shields.io/badge/SmoothUI-4.5.0-18181B?style=flat-square&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0NDMgNTk3Ij48cGF0aCBmaWxsPSIjZmZmIiBkPSJNMjA5LjUxMSA4MS45OTk4QzEwMC45ODcgODEuOTk5OCAxMy4wMTA3IDE2OS45NzYgMTMuMDEwNyAyNzguNUg0MDYuMDExQzQwNi4wMTEgMTY5Ljk3NiAzMTguMDM1IDgxLjk5OTggMjA5LjUxMSA4MS45OTk4WiIvPjxwYXRoIGZpbGw9IiNmZmYiIGQ9Ik0zMS4wMTA3IDI3OS4wN0MzNy43Nzk3IDI3OS45MjQgODguMDAxIDI3OS4wNyA4OC4wMDEgMjc5LjA3TDIxMS4wMDEgMjc5LjA3QzIxMS4wMDEgMjc5LjA3IDI4MS4zOTUgMjc5LjEwMiAzMjYuNTAxIDI3OS4wN0MzNTEuMDMzIDI3OS4wNTIgMzQwLjUwMSAyNzkgMzg5LjMxOSAyNzlDMzg4Ljg0MyAyODQuOTgzIDM4Ny43NjUgMjkxLjAxOSAzODYuOTU0IDI5Ni45NzRMMzgyLjMxNCAzMzEuMjQyTDM2OS40MDYgNDMxLjc0OUMzNjYuMDY4IDQ1OC41MDIgMzYzLjM2NiA0ODUuMzM0IDM1OS45MDkgNTEyLjA3QzM1OC40MDQgNTIzLjcxMSAzNTcuNDgzIDUzNi4xNjkgMzU0LjYyMSA1NDcuNTM5QzM1My40NDQgNTUwLjQ1OSAzNTIuMDM0IDU1My4xMDYgMzUwLjEzIDU1NS42MTJDMzMxLjA0MSA1ODAuNzM3IDI4NC4xODQgNTg4Ljk1IDI1NC4zOTYgNTkzLjA3NUMyMzkuMDY3IDU5NS4zMDkgMjIzLjU5MiA1OTYuMzg1IDIwOC4xMDIgNTk2LjI5NkMxNzMuNTE5IDU5NS44MjkgMTA5Ljc3NSA1ODYuODU1IDgxLjk2OTggNTY1LjU4Qzc1Ljc5NjggNTYwLjg1NiA3MC4wNzY4IDU1NS4wMjggNjcuNjg0OCA1NDcuNDYzQzY1LjQ2NDggNTQwLjQ0IDY1LjAzMzggNTMyLjI0MiA2NC4wMjE4IDUyNC45NTVMNTcuOTMxNyA0ODEuMjUyTDMxLjAxMDcgMjc5LjA3WiIvPjxyZWN0IGZpbGw9IiNmZmYiIGhlaWdodD0iNzYiIHJ4PSIxMCIgd2lkdGg9IjQyMCIgeT0iMjUxIi8%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTMzNS40OTMgMTEuODk3MkMzMzUuODk4IDEyLjA3MTkgMzM2LjI4MyAxMi4yNzI5IDMzNi42NTIgMTIuNDkyNEw0MzMuMDQgNTQuMTMxNEM0MzguMTEgNTYuMzIxNiA0NDAuNDQ0IDYyLjIwNzIgNDM4LjI1NCA2Ny4yNzcyTDQzMC4zMjIgODUuNjM3MkM0MjguMTMyIDkwLjcwNyA0MjIuMjQ3IDkzLjA0MTcgNDE3LjE3NyA5MC44NTE1TDMyOC43NzYgNTIuNjYyOEwyOTAuNjg2IDE0MC44MzVDMjg4LjQ5NiAxNDUuOTA1IDI4Mi42MSAxNDguMjQgMjc3LjU0IDE0Ni4wNDlMMjU5LjE4IDEzOC4xMThDMjU0LjExIDEzNS45MjggMjUxLjc3NiAxMzAuMDQyIDI1My45NjYgMTI0Ljk3MkwzMDMuOTg3IDkuMTgwMDNDMzA2LjE3OCA0LjExMDA0IDMxMi4wNjMgMS43NzU1MiAzMTcuMTMzIDMuOTY1NzNMMzM1LjQ5MyAxMS44OTcyWiIvPjxwYXRoIHN0cm9rZT0iIzU1NSIgZD0iTTE1MCA0MzIgUTIyMS41IDQ5NCAyOTMgNDMyIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS13aWR0aD0iMzAiLz48cmVjdCBmaWxsPSIjNTU1IiBoZWlnaHQ9IjE1NyIgcng9IjE4IiB3aWR0aD0iNTAiIHg9IjExOCIgeT0iMjIyIi8%2BPHJlY3QgZmlsbD0iIzU1NSIgaGVpZ2h0PSIxNTciIHJ4PSIxOCIgd2lkdGg9IjUwIiB4PSIyNTIiIHk9IjIyMiIvPjwvc3ZnPg%3D%3D)](https://smoothui.dev/)
[![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-1F2328?style=flat-square)](#-下载安装)
[![License](https://img.shields.io/badge/License-AGPL--3.0-57606A?style=flat-square)](LICENSE)
[![Stars](https://img.shields.io/github/stars/ldm0715/BiliEmojiDD?style=flat-square&label=Stars&logo=github&color=FB7299)](https://github.com/ldm0715/BiliEmojiDD/stargazers)
[![Release](https://img.shields.io/github/v/release/ldm0715/BiliEmojiDD?include_prereleases&style=flat-square&label=版本&color=FB7299)](https://github.com/ldm0715/BiliEmojiDD/releases)

[✨ 核心特性](#-核心特性) · [📦 下载安装](#-下载安装) · [📋 更新日志](CHANGES.md) · [🛠️ 从源码构建](#️-从源码构建) · [🐛 问题反馈](https://github.com/ldm0715/BiliEmojiDD/issues)

</div>

<p align="center">
  <img src="docs/images/home.png" alt="BiliEmojiDD 主界面" width="860" />
</p>

B 站网页和客户端都不支持批量保存表情包与收藏集原图。**BiliEmojiDD** 把找表情、看大图、播动态视频、一键复制动图和批量下载收进同一个桌面窗口里，开箱即用。

## ✨ 核心特性

- **表情包与直播间**：支持按包 ID、房间号、链接或 `uid:` 查询；登录后可浏览全部表情包与已关注主播直播间，并置顶常用查询。
- **收藏集广场、热榜与已购**：免登录逛推荐广场、日/周/月热榜或关键词搜索，登录后查看我的收藏集；内置高清灯箱与动态视频剧场，支持按需拆分下载。
- **收藏集模拟抽卡**：实体箔包撕拉与官方公示概率模拟，支持单抽/十连、跳过动画、默认翻卡与本池出货图鉴记录。
- **动图一键复制**：悬停播放 GIF，右键直接将静态图或动图复制到剪贴板，聊天窗口随手粘贴。
- **统一批量下载**：表情包、直播间与收藏集同队列管理，支持 1–16 线程并发与按包选择 GIF，失败项保留重试。
- **流畅桌面体验**：本地缓存秒开、`Ctrl+K` 全局直达、浅/深色主题切换、网络代理配置与应用内断点续传更新。

## 📦 下载安装

支持 **Windows 10 / Windows 11（x64）**，前往 **[GitHub Releases](https://github.com/ldm0715/BiliEmojiDD/releases)** 获取最新版本：

| 发布包 | 说明 |
| --- | --- |
| `BiliEmojiDD-Setup-<version>.exe` | **推荐**，安装向导，可自选安装目录并自动创建桌面与开始菜单快捷方式 |
| `BiliEmojiDD-<version>-win64.zip` | 绿色免安装版，解压后直接运行 `BiliEmojiDD.exe` 即可使用 |

> 🔒 所有配置、搜索记录与本地缓存都保存在本机 `%APPDATA%\biliEmojiDD`，登录信息仅用于连接 B 站，不收集任何使用数据。

## 🛠️ 从源码构建

| 依赖项 | 版本 / 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11（x64） |
| Node.js | Node.js `20+` |
| 包管理器 | `pnpm`（`9+`） |

```bash
git clone https://github.com/ldm0715/BiliEmojiDD.git
cd BiliEmojiDD
pnpm install
pnpm dev
```

```bash
pnpm run typecheck   # 类型检查
pnpm run test        # 单元测试
pnpm run dist:win    # 打包 Windows 安装包与便携 zip（输出至 release/）
```

## ⚖️ 声明与开源协议

- **非官方声明**：本项目为个人学习与素材整理用途的非官方第三方工具，与哔哩哔哩（Bilibili）官方无任何关联；下载素材版权归原作者及对应版权方所有，请勿用于商业或侵权用途。
- **旧版归档**：原 Python / Qt 版本已停止维护，代码保留在 [`legacy/qt`](https://github.com/ldm0715/BiliEmojiDD/tree/legacy/qt) 分支。
- **许可证**：基于 **[GNU AGPL-3.0](LICENSE)** 协议开源，完整依赖见 [`package.json`](package.json)。
