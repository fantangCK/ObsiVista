# ObsiVista 工作约定

- 网站代码、公开内容快照、提交和工作流归属本仓库。
- 本地 Obsidian Vault 和旧博客是只读内容来源。构建与 CI 仅使用本仓库的公开快照。
- Obsidian 解析、路径解析和安全边界位于 `packages/obsidian-compat`。
- 将新增 Markdown 语法及权限边界写入测试样本，修改后运行 `pnpm test`、`pnpm lint`、`pnpm typecheck` 和 `pnpm build`。
- 保留上游许可证与第三方素材声明。
