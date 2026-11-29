# Obsidian Markdown 兼容情况

| 功能 | 当前支持 |
| --- | --- |
| 发布标记 | 按标记发布使用布尔值 `publish: true`；整库模式包含未标记笔记。设置 `publish: false` 或草稿时跳过。 |
| WikiLinks | 路径、中文文件名、别名、文档标题与段落末尾块锚点。重名时用完整路径。 |
| 笔记嵌入 | 独立一行的全文、标题节或顶层段落块。循环、超深、私密及缺失引用会报告。 |
| 图片、附件与封面 | 支持附件目录和整库模式下公开笔记引用的 Vault 内相对路径附件。图片支持宽高，其他文件生成链接。 |
| Callout | 普通提示、默认展开和默认折叠。 |
| 高亮与注释 | 支持普通文本高亮和成对 Obsidian 注释，保护 Markdown 代码和公式。 |
| 标准扩展 | 由 AST 和 Mizuki 处理表格、任务列表、脚注、KaTeX 和普通 Mermaid 图。 |
| HTML、SVG | 保留常见排版标签和安全的链接属性，过滤脚本、事件属性和未知标签。附件采用光栅图片及规定的媒体格式。 |
| Dataview 与 DataviewJS | Dataview 的文件夹列表和路径包含查询可生成站内文章链接。DataviewJS、其他查询和内联查询可导入插件生成的静态结果，遇到原始查询会报告。 |
| Excalidraw 与 Templater | Excalidraw 支持从附件目录读取同名 .excalidraw.png。Templater 可直接导入生成后的 Markdown。 |
| Admonition、Auto Card Link | 保留提示块及其折叠状态，链接卡显示标题、摘要、来源与缩略图。 |
| Codeblock Customizer | 代码块标题转为网站的代码标题。编辑器中的样式和交互仍由 Obsidian 提供。 |
| 编辑器插件 | Editing Toolbar、Easy Typing、Obsidian Git 和 Style Settings 在 Obsidian 中使用，网站读取其保存的 Markdown。 |
| Blog Publisher | 读取 pub-blog 标记、日期、媒体地址及匹配的站内链接。 |
| Canvas、Bases、图表 | 等待相应适配。 |

兼容性测试样本位于 `tests/fixtures/vault`。运行 `pnpm report <vault>` 查看当前 Vault 的扫描结果。
