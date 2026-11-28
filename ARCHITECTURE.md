# ObsiVista 架构

Vault 中的公开 Markdown 经过本地同步生成 `published/posts` 和 `published/assets`。Mizuki 通过 Astro Content Collections 读取文章，Astro 为哈希命名的附件生成静态路由，Pagefind 从构建后的 HTML 生成搜索索引。GitHub Actions 仅需站点仓库和公开快照即可运行。

`packages/obsidian-compat/vault.ts` 负责解析 Markdown AST、处理发布标记、解析链接与附件、限制嵌入深度。文章元数据按字段白名单导出。源码 HTML 在同步时删除，Callout、图片尺寸和块锚点由转换器生成。附件只从指定一级目录内解析，按内容哈希去重。

Mizuki 采用上游提交 `14da4262d8aa1d93dc8cff11705f14918ed7369f`，主题版本 9.0（Apache-2.0，部分组件保留 MIT 声明），依赖锁定 Astro 7.1.3。上游实际使用 Svelte 组件，项目保留原有交互组件体系。字体默认使用系统字体，构建无需请求主题的第三方字体服务。

[主题源码](https://github.com/matsuzaka-yuki/Mizuki) · [Blog Publisher](https://github.com/joeytoday/obsidian-blog-publisher)
