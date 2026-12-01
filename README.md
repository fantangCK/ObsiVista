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

方糖小记可以直接读取 E:/ProgramProject/Obsidian 的现有目录。给要公开的笔记添加以下属性，然后用 --whole-vault 扫描。笔记可以留在计算机、人文、三维等原目录。笔记引用的同级「附件」目录可直接使用，普通模式仍使用 Blog 和 Attachments。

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
pnpm validate --whole-vault "E:/ProgramProject/Obsidian"
pnpm report --whole-vault "E:/ProgramProject/Obsidian"
pnpm sync --whole-vault "E:/ProgramProject/Obsidian" --strict
pnpm build
pnpm preview
```

严格模式在遇到兼容性问题时保留上一次成功生成的快照。去掉 `--strict` 会生成可安全转换的内容，并输出问题列表。检查 `published/` 的变更后提交和推送这一目录，其中包含待公开的文章与附件。

### 整库发布

使用整库模式时，普通 Markdown 笔记无需逐篇添加发布标记。模板、私密目录、隐藏目录、Excalidraw 绘图源，以及明确设为不发布或草稿的笔记会跳过。缺少标题和日期时使用文件名和修改日期。站点按顶层文件夹归类，笔记可以用 slug 固定地址。

```powershell
pnpm report --all-notes "E:/ProgramProject/Obsidian"
pnpm sync --all-notes "E:/ProgramProject/Obsidian"
$env:SITE_URL = "https://fantangck.top/"
pnpm build
```

整库快照保存在本机，供构建和上传到自有服务器使用。上传前用 pnpm preview 核对可见内容。

### 导入 Blog Publisher 1.3.1

将插件的内容发布路径设为 `Blog/`，图片上传路径设为 `Attachments/`，图片 URL 前缀设为 `/img/user/`。从本地导出目录或暂存仓库的检出目录导入。

笔记需要 `pub-blog: true`、`title`、`published`（也可用 `publishDate`）。若插件筛选 Frontmatter 字段，保留 `slug`、`title`、`published`、`publishDate`、`publish` 和 `draft`。每篇文章使用一种导入方式，以免重复 slug。

```sh
pnpm report --publisher "E:/path/to/export"
pnpm sync --publisher "E:/path/to/export"
pnpm build
```

导入结果写入 `published-plugin/`，可审阅后提交。常用的 Dataview 文件夹列表在构建前生成为站内链接，可折叠的 Admonition 保持折叠交互，Auto Card Link 保留标题、摘要、来源和缩略图。Mermaid 围栏代码会渲染成图表。可用 `![[架构.drawio]]` 或 `![[流程.excalidraw]]` 引用同名的 `架构.drawio.png` 或 `流程.excalidraw.png`，导出图放在发布流程可访问的附件目录中。仓库文章的 `plantuml` 围栏由配置的 PlantUML 服务生成图像，Vault 中的 PlantUML 可先导出图片再嵌入。DataviewJS 和其他未支持的查询可以由插件先生成静态结果。

## 自建网站的静态部署

在本地设置 `SITE_URL` 为正式站点的 HTTPS 根地址，然后构建。以下是 Windows PowerShell 示例，请把示例域名换成自己的域名。

```powershell
pnpm install --frozen-lockfile
$env:SITE_URL = "https://blog.example.com/"
pnpm build
```

运行 `pnpm preview` 可先检查构建结果。将 `dist/` **里面的文件和目录**上传到网站根目录，保留原有目录结构。文章、附件、备案图标、RSS 和 Pagefind 搜索索引都在其中。网站服务器只需提供静态文件，并将目录请求解析到对应的 `index.html`。

GitHub Actions 负责验证测试、类型检查和构建。站点发布由你在自己的服务器上完成。


站点名称和 Banner 位于 `src/config/siteConfig.ts`。备案内容位于 `src/FooterConfig.html`。

更多内容见 [架构](ARCHITECTURE.md)、[开发任务](TASKS.md) 和 [Markdown 兼容情况](docs/obsidian-compatibility.md)。
