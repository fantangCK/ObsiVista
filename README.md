# 方糖小记

ObsiVista 是「方糖小记」的站点仓库。网站基于 Astro 与 Mizuki，由 Obsidian 笔记生成静态文章。

## 启动

需要 Node.js 22.19+ 和 pnpm 11。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

开发地址是 http://localhost:3000/。归档、搜索入口、主题切换和文章页面沿用 Mizuki。全文搜索在生产构建后可通过 `pnpm preview` 验证。

## 从 Obsidian 发布

在 Vault 下的 `Blog/Posts/` 编写 Markdown 笔记，把准备公开的附件放在 `Attachments/`。Windows 默认 Vault 路径是 `E:\ProgramProject\Obsidian`，可通过命令参数或 `OBSIDIAN_VAULT` 覆盖。通过 `OBSIDIAN_BLOG_DIR` 和 `OBSIDIAN_ATTACHMENTS_DIR` 可以指定两个一级目录。

```yaml
---
title: 第一篇文章
slug: first-post
published: 2026-11-28
publish: true
draft: false
tags: [技术]
---
```

保持 `slug` 不变，笔记移动或改名后仍使用同一文章地址。重名笔记通过完整路径引用，并使用各自的 slug。

```sh
pnpm validate "E:/ProgramProject/Obsidian"
pnpm report "E:/ProgramProject/Obsidian"
pnpm sync "E:/ProgramProject/Obsidian" --strict
pnpm build
pnpm preview
```

严格模式在遇到兼容性问题时保留上一次成功生成的快照。去掉 `--strict` 会生成可安全转换的内容，并输出问题列表。检查 `published/` 的变更后提交和推送这一目录，其中包含待公开的文章与附件。

### 导入 Blog Publisher 1.3.1

将插件的内容发布路径设为 `Blog/`，图片上传路径设为 `Attachments/`，图片 URL 前缀设为 `/img/user/`。从本地导出目录或暂存仓库的检出目录导入。

笔记需要 `pub-blog: true`、`title`、`published`（也可用 `publishDate`）。若插件筛选 Frontmatter 字段，保留 `slug`、`title`、`published`、`publishDate`、`publish` 和 `draft`。每篇文章使用一种导入方式，以免重复 slug。

```sh
pnpm report --publisher "E:/path/to/export"
pnpm sync --publisher "E:/path/to/export"
pnpm build
```

导入结果写入 `published-plugin/`，可审阅后提交。Dataview 或 DataviewJS 的结果需先在 Obsidian 核对公开范围。Excalidraw 支持同名 PNG，Admonition 支持折叠提示块，Auto Card Link 转为普通外链。

## 部署

GitHub Actions 验证并打包静态站点，产物名为 `obsivista-static`。在 GitHub 仓库的 Actions variables 设置 `SITE_URL` 为最终 HTTPS 站点根地址。站点以根路径部署。

- Cloudflare Pages 或 Vercel 可接入此仓库，将构建命令设为 `pnpm build`，输出目录设为 `dist`，Node 版本设为 22，并配置 `SITE_URL`。
- 自建服务器可下载 Actions 构建产物，将文件解压后部署至对应网站的文档根目录。

站点名称和 Banner 位于 `src/config/siteConfig.ts`。备案内容位于 `src/FooterConfig.html`。

更多内容见 [架构](ARCHITECTURE.md)、[开发任务](TASKS.md) 和 [Markdown 兼容情况](docs/obsidian-compatibility.md)。
