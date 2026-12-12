<div align="center">

<img src="src/renderer/src/assets/logo.svg" width="104" height="104" alt="BiliEmojiDD" />

# BiliEmojiDD

**为 Windows 打造的 B 站表情包与收藏集桌面下载器**

[![Release](https://img.shields.io/github/v/release/ldm0715/BiliEmojiDD?include_prereleases&style=flat-square&label=版本&color=FB7299)](https://github.com/ldm0715/BiliEmojiDD/releases)
[![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-1F2328?style=flat-square)](#-下载安装)
[![License](https://img.shields.io/badge/License-AGPL--3.0-57606A?style=flat-square)](LICENSE)

[✨ 核心特性](#-核心特性) · [📦 下载安装](#-下载安装) · [📋 更新日志](CHANGES.md) · [🛠️ 从源码构建](#️-从源码构建) · [🐛 问题反馈](https://github.com/ldm0715/BiliEmojiDD/issues)

</div>

<p align="center">
  <img src="docs/images/home.png" alt="BiliEmojiDD 主界面" width="860" />
</p>

B 站网页和客户端都不支持批量保存表情包与收藏集原图。**BiliEmojiDD** 把找表情、看大图、播动态视频、一键复制动图和批量下载收进同一个桌面窗口里，开箱即用。

## ✨ 核心特性

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>😄 表情包浏览与查找</h4>
      <ul>
        <li>扫码或粘贴 Cookie 登录后，可查看全部 B 站表情包并提取直播间专属表情，支持按名称 / ID 快速搜索与「仅看 GIF」</li>
        <li>不登录也能按表情包 ID 直接查看并下载完整表情包</li>
        <li>支持分栏快速切包与三档网格大小切换，已经下载过的表情包会自动标记并支持一键打开文件夹</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>🎞️ 收藏集画廊与视频播放</h4>
      <ul>
        <li>免登录输入关键词搜索 B 站收藏集与装扮，一键过滤掉不可下载的普通装扮</li>
        <li>点开图片即可在大图看图器里滚轮缩放、拖拽查看，还能切换棋盘 / 浅色 / 深色背景看清透明底表情</li>
        <li>动态视频直接在应用里流畅播放，下载时可按需选择「仅图片」「仅视频」或「全部」</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>📋 动图一键复制与批量下载</h4>
      <ul>
        <li>鼠标悬停自动播放 GIF 动图，右键直接把原图或动图复制到剪贴板，聊天窗口随手粘贴</li>
        <li>表情包、收藏集和直播间表情都能勾选加入同一个下载队列，支持单独决定每个包要不要下 GIF</li>
        <li>支持多文件同时下载（1–16 线程可调），自动识别真实图片格式，失败项目会留在队列里方便重试</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>⚡ 顺手的桌面体验</h4>
      <ul>
        <li>图片与列表自动缓存在本地，看过的内容再次打开秒出，翻阅成百上千个表情包依然流畅</li>
        <li>按 <code>Ctrl+K</code> 随时呼出快捷搜索直达任意页面，也支持 <code>Alt+1..5</code> 快捷键切页</li>
        <li>支持浅色 / 深色主题切换、系统/自定义网络代理、自动检查新版本并汇总显示历史更新内容</li>
      </ul>
    </td>
  </tr>
</table>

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
