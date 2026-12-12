<div align="center">

<img src="src/renderer/src/assets/logo.svg" width="104" height="104" alt="BiliEmojiDD" />

# BiliEmojiDD

**为 Windows 打造的 B 站表情包与收藏集桌面下载器**

[![Release](https://img.shields.io/github/v/release/ldm0715/BiliEmojiDD?include_prereleases&style=flat-square&label=版本&color=0078D4)](https://github.com/ldm0715/BiliEmojiDD/releases)
[![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-1F2328?style=flat-square)](#-下载安装)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](#-从源码构建)
[![License](https://img.shields.io/badge/License-AGPL--3.0-57606A?style=flat-square)](LICENSE)

[✨ 核心特性](#-核心特性) · [📦 下载安装](#-下载安装) · [🛠️ 从源码构建](#️-从源码构建) · [🐛 问题反馈](https://github.com/ldm0715/BiliEmojiDD/issues)

</div>

<p align="center">
  <img src="docs/images/home.png" alt="BiliEmojiDD 主界面" width="860" />
</p>

B 站网页与客户端没有提供表情包和收藏集的原图/动图批量导出能力。**BiliEmojiDD** 基于 **Electron + React 19 + Tailwind CSS v4** 重写桌面端，把全量表情包检索、直播间专属表情、收藏集画廊/视频剧场、动图一键复制与多线程批量落盘收进同一个顺手的工作台。

## ✨ 核心特性

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>😄 表情包全量检索与免登录直查</h4>
      <ul>
        <li>扫码或粘贴 Cookie 拉取 B 站全量表情包，支持名称 / ID 本地秒级过滤与「仅看 GIF」筛选</li>
        <li>免登录按表情包 ID 直查完整包内容，支持按房间号提取直播间专属表情</li>
        <li>分栏详情页快速切换表情包、三档网格密度无缝重排，已下载目录自动高亮标识</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>🎞️ 收藏集画廊与动态视频剧场</h4>
      <ul>
        <li>关键词搜索 B 站装扮与收藏集，支持仅看可下载收藏集过滤</li>
        <li>内置高清灯箱看图器（滚轮缩放、拖拽平移、暗/亮/棋盘底色切换、胶片缩略图轨）</li>
        <li>动态视频直接在内置剧场播放，自动识别备用线路并刷新签名，支持「仅图片 / 仅视频 / 全部」拆分下载</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>📋 动图一键复制与混合下载队列</h4>
      <ul>
        <li>网格内悬停自动播放 GIF 动图，右键或点按按钮直接把原图 / 动图写入系统剪贴板</li>
        <li>跨表情包、收藏集与直播间自由多选加入统一队列，逐包控制是否下载 GIF</li>
        <li>1–16 线程并发落盘、文件头魔数自动校正扩展名，失败项自动保留在队列中便于重试</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>⚡ 本地缓存与桌面效率体验</h4>
      <ul>
        <li>内置 <code>bili-media://</code> 本地磁盘 LRU 缩略图与接口 TTL 缓存，大列表虚拟滚动丝滑不卡顿</li>
        <li>全局 <code>Ctrl+K</code> 命令面板与 <code>Alt+1..5</code> 工作区快捷键，支持数字/关键词万能直达</li>
        <li>支持直连 / 跟随系统 / 自定义（HTTP/SOCKS5）代理、高 DPI 窗口记忆与浅色 / 深色液体切换</li>
      </ul>
    </td>
  </tr>
</table>

## 📦 下载安装

支持 **Windows 10 / Windows 11（x64）**，前往 **[GitHub Releases](https://github.com/ldm0715/BiliEmojiDD/releases)** 下载最新版本：

| 发布包 | 说明 |
| --- | --- |
| `BiliEmojiDD-Setup-<version>.exe` | **推荐**，标准安装向导，支持自定义安装目录并创建桌面 / 开始菜单快捷方式 |
| `BiliEmojiDD-<version>-win64.zip` | 绿色便携版，解压后运行 `BiliEmojiDD.exe` 即可使用 |

> 🔒 所有配置、搜索历史与缓存均保存在本机 `%APPDATA%\biliEmojiDD`，登录凭据仅用于本地请求 B 站接口，无任何遥测或第三方上报。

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

常用脚本：

```bash
pnpm run typecheck   # 主进程与渲染进程 TypeScript 类型检查
pnpm run test        # Vitest 单元测试
pnpm run build       # 生产构建（输出至 out/）
pnpm run dist:win    # 打包 Windows NSIS 安装包与便携 zip（输出至 release/）
```

## ⚖️ 声明与开源协议

- **非官方声明**：本项目为个人学习与素材整理用途的非官方第三方工具，与哔哩哔哩（Bilibili）官方无任何关联；仅调用公开或用户已登录授权的接口，下载素材版权归原作者及对应版权方所有，请勿用于任何商业或侵权用途。
- **旧版归档**：原 Python / PySide6（Qt）版本已停止维护，源码完整归档于 [`legacy/qt`](https://github.com/ldm0715/BiliEmojiDD/tree/legacy/qt) 分支。
- **许可证**：基于 **[GNU AGPL-3.0](LICENSE)** 协议开源。主要依赖包括 [Electron](https://www.electronjs.org/)、[React](https://react.dev/)、[Tailwind CSS](https://tailwindcss.com/)、[Motion](https://motion.dev/)、[react-virtuoso](https://virtuoso.dev/) 与 [undici](https://undici.nodejs.org/)，完整依赖清单见 [`package.json`](package.json)。
