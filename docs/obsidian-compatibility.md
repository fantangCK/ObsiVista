# Obsidian Markdown 兼容情况

| 功能 | 当前支持 |
| --- | --- |
| 发布标记 | 公开笔记需使用布尔值 `publish: true`。设置为草稿时跳过。 |
| WikiLinks | 路径、中文文件名、别名、文档标题与段落末尾块锚点。重名时用完整路径。 |
| 笔记嵌入 | 独立一行的全文、标题节或顶层段落块。循环、超深、私密及缺失引用会报告。 |
| 图片、附件与封面 | 指定附件目录内的图片及有限的媒体格式。图片支持宽高，其他文件生成链接。 |
| Callout | 普通提示、默认展开和默认折叠。 |
| 高亮与注释 | 支持普通文本高亮和成对 Obsidian 注释，保护 Markdown 代码和公式。 |
| 标准扩展 | 由 AST 和 Mizuki 处理表格、任务列表、脚注、KaTeX 和普通 Mermaid 图。 |
| HTML、SVG | 过滤笔记中的原始 HTML。附件采用光栅图片及规定的媒体格式。 |
| Dataview 与 DataviewJS | 使用 Obsidian 核对并导出为普通 Markdown。原始代码块跳过并报告。 |
| Excalidraw 与 Templater | 可手动引用导出的 PNG，或提交 Templater 生成后的 Markdown。 |
| Canvas、Bases、图表 | 等待相应适配。 |

兼容性测试样本位于 `tests/fixtures/vault`。运行 `pnpm report <vault>` 查看当前 Vault 的扫描结果。
