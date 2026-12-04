# ObsiVista · 方糖小记

ObsiVista 把 Obsidian 笔记转换为 Astro 静态页面，支持双链、笔记嵌入、Callout、附件和 Pagefind 全文搜索。站点主题基于 Mizuki，并采用了部分 Firefly 组件。

[在线站点](https://fantangck.github.io/ObsiVista/) · [Markdown 兼容表](docs/obsidian-compatibility.md) · [项目架构](ARCHITECTURE.md)

## 使用许可

**ObsiVista 自有代码仅授权非商业使用**，适用 [PolyForm Noncommercial 1.0.0](LICENSE-NONCOMMERCIAL.md)。方糖小记的原创文章和公开笔记快照适用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)，有单独标注的内容按其标注处理。商业使用须另行取得相应权利人的许可。

Mizuki 的 Apache-2.0、Fuwari 与 Firefly 的 MIT 授权以及第三方素材条款继续适用于各自的内容。此前已经授予的许可按原条款有效。分发时请保留适用的许可和版权声明。[Apache-2.0](LICENSE) · [MIT](LICENSE.MIT) · [第三方声明](THIRD_PARTY_NOTICES.md)

## 从 Obsidian 转换为 Astro 页面

### 1. 下载项目并安装依赖

需要 Node.js 22.23.4 或更新版本，以及 `package.json` 指定的 pnpm 版本。要在自己的 GitHub 账号下发布，可以先 fork 本仓库，再克隆你的 fork。接管站点前可以在 `src/config/siteConfig.ts`、`src/config/profileConfig.ts` 和 `src/FooterConfig.html` 中替换站点名称、作者信息和页脚，按需调整 `src/content/posts/` 中随仓库提供的文章。

```sh
git clone https://github.com/fantangCK/ObsiVista.git
cd ObsiVista
pnpm install --frozen-lockfile
```

### 2. 给要发布的笔记添加属性

在 Vault 中创建一篇笔记，或在 Obsidian 的属性面板里给已有笔记添加以下字段。`publish` 是布尔值，`slug` 会用在文章地址 `/posts/first-post/`，建议发布后保持稳定。

```markdown
---
title: 第一篇笔记
slug: first-post
published: 2026-12-04
publish: true
draft: false
tags: [笔记]
---

这是一篇从 Obsidian 转换的笔记。
```

可以用 `[[另一篇笔记]]` 链接到同样标为公开的笔记，或用 `![[截图.png]]` 嵌入 Vault 内可访问的附件。中文文件名可直接使用，遇到重名笔记时用完整的 Vault 相对路径。

### 3. 生成并核对公开快照

在 ObsiVista 仓库根目录运行下列命令，把示例路径换成你的 Vault 路径。`--whole-vault` 支持笔记保留在原有目录，并根据发布属性选择内容。

```sh
pnpm report --whole-vault "D:/Obsidian/MyVault"
pnpm sync --whole-vault "D:/Obsidian/MyVault" --strict
pnpm build
pnpm preview
```

`report` 列出待发布的笔记、附件和兼容性问题。严格同步遇到问题时保留上次成功生成的快照。同步成功后，`published/posts/` 包含转换后的 Markdown，`published/assets/` 包含被引用的附件，Astro 将页面和附件写入 `dist/`。打开预览终端给出的地址，检查 `/posts/first-post/`、图片、双链和全文搜索。

确认文章和附件都适合公开后，提交 `published/` 并推送。GitHub Actions 只使用仓库中已提交的内容构建站点，Obsidian Vault 留在本机。

```sh
git status --short -- published
git add -- published
git commit -m "Publish reviewed Obsidian notes"
git push
```

### 其他导入方式

| 来源 | 同步命令 | 输出 |
| --- | --- | --- |
| Vault 的 `Blog/` 与 `Attachments/` | `pnpm sync "D:/Obsidian/MyVault" --strict` | `published/` |
| 整库本地预览，包含未标记的笔记 | `pnpm sync --all-notes "D:/Obsidian/MyVault"` | `published-all/`，由 Git 忽略 |
| Blog Publisher 导出目录 | `pnpm sync --publisher "D:/Obsidian/Export" --strict` | `published-plugin/` |

整库本地预览仍会跳过模板、私密和隐藏目录，以及显式设为草稿或 `publish: false` 的笔记。由于 Astro 本地构建会读取 `published-all/`，制作待公开的 `dist/` 时请从没有此目录的干净检出运行构建。

Blog Publisher 导入预期内容位于 `Blog/`、附件位于 `Attachments/`，默认图片 URL 前缀为 `/img/user/`。导出的文章需要 `pub-blog: true`、`title` 和 `published` 或 `publishDate`。同一篇文章使用一种导入方式，避免重复 slug。可用普通 Mermaid、常见 Callout、Dataview 文件夹查询和同名 PNG 形式的绘图附件，详情见 [Obsidian 兼容表](docs/obsidian-compatibility.md)。

## 部署

在 GitHub 仓库的 **Settings → Pages → Build and deployment** 中，将 **Source** 设为 **GitHub Actions**。推送到 `main` 后，工作流会运行测试、Lint、类型检查和静态构建，并上传 `dist/`。仓库启用 Pages 后，成功的 `main` 运行会发布该产物，也可以在 **Actions → Verify and build → Run workflow** 手动触发。

项目仓库的默认地址为 `https://<用户名>.github.io/<仓库名>/`。如果仓库命名为 `<用户名>.github.io`，地址使用域名根路径。工作流从仓库名称推导对应的 Astro 基础路径。

### 自定义域名与备案

`pnpm build` 默认隐藏 ICP 和公安备案。`-beian` 在全站页脚显示 `src/FooterConfig.html` 中配置的备案信息，自建站点可以先替换成自己的备案号。`-domain` 接受域名或完整 HTTPS 地址，也可以指定子目录。

```sh
pnpm build
pnpm build -beian
pnpm build -domain notes.example.com
pnpm build -beian -domain https://example.com/notes/
```

每条命令都会为对应地址重新生成 `dist/`。将目录中的文件按原结构上传到静态托管服务，并挂载到传入的路径。域名解析和 HTTPS 证书由托管服务配置。

## 本地开发

`pnpm dev` 启动开发服务器，默认地址为 `http://localhost:3000/`。全文搜索索引由 `pnpm build` 生成，可用 `pnpm preview` 检查。提交代码前运行 `pnpm test`、`pnpm lint`、`pnpm typecheck` 和 `pnpm build`。
