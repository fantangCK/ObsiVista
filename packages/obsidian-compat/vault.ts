import sanitizeHtml from "sanitize-html";
import { createHash } from "node:crypto";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { join, posix } from "node:path";
import matter from "gray-matter";
import { slug } from "github-slugger";
import { fromMarkdown } from "mdast-util-from-markdown";
import { toMarkdown } from "mdast-util-to-markdown";
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm";
import { mathFromMarkdown, mathToMarkdown } from "mdast-util-math";
import { gfm } from "micromark-extension-gfm";
import { math } from "micromark-extension-math";
import type { Root, RootContent } from "mdast";

const forbidden = /(?:^|\/)(?:private|templates|私密|模板|\.[^/]+)(?:\/|$)/i;
const extensions = /\.(?:png|jpe?g|webp|avif|gif|mp4|webm|mp3|ogg|pdf|glb)$/i;
const image = /\.(?:png|jpe?g|webp|avif|gif)$/i;
const textLimit = 1024 * 1024;
const assetLimit = 20 * 1024 * 1024;
const wiki = /(!?)\[\[([^\]\n]+)\]\]|==([^=\n]+)==/g;
const blockId = /(?:^|\s)\^([a-zA-Z0-9-]+)$/;
const frontmatterKeys = [
	"description",
	"category",
	"tags",
	"featured",
	"pinned",
	"type",
	"status",
	"toc",
] as const;
const htmlTags = [
	"table",
	"thead",
	"tbody",
	"tfoot",
	"tr",
	"th",
	"td",
	"caption",
	"ul",
	"ol",
	"li",
	"p",
	"blockquote",
	"div",
	"span",
	"strong",
	"em",
	"b",
	"i",
	"s",
	"u",
	"sub",
	"sup",
	"small",
	"font",
	"center",
	"code",
	"pre",
	"br",
	"hr",
	"mark",
	"details",
	"summary",
	"a",
] as const;
const htmlTagSet = new Set<string>(htmlTags);

type Fields = Record<string, unknown>;
type Note = { path: string; id: string; fields: Fields; tree: Root };
type ImportOptions = {
	publisher?: boolean;
	imagePrefix?: string;
	wholeVault?: boolean;
	allNotes?: boolean;
};
type Issue = { code: string; source: string };
export type Snapshot = {
	posts: Map<string, string>;
	assets: Map<string, Buffer>;
	issues: Issue[];
};

function parse(value: string) {
	return fromMarkdown(value, {
		extensions: [gfm(), math()],
		mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()],
	});
}

function markdown(nodes: RootContent[]) {
	return toMarkdown(
		{ type: "root", children: nodes },
		{
			extensions: [gfmToMarkdown(), mathToMarkdown()],
		},
	);
}

function readableSlug(value: string) {
	const result = slug(value)
		.replace(/[\\/_]+/g, "-")
		.replace(/-{2,}/g, "-")
		.replace(/^-|-$/g, "");
	return result || "note";
}

function noteSlug(source: string, duplicateBaseSlugs: Set<string>) {
	const basename = posix.basename(source).replace(/\.md$/i, "");
	const base = readableSlug(basename);
	if (!duplicateBaseSlugs.has(base.toLowerCase())) return base;
	const folders = posix
		.dirname(source)
		.split("/")
		.filter((part) => part && part !== ".")
		.map(readableSlug);
	if (folders.length) return [...folders, base].join("-");
	const pathHash = createHash("sha256")
		.update(source)
		.digest("hex")
		.slice(0, 6);
	return `${base}-${pathHash}`;
}

function sanitizeHtmlFragment(
	value: string,
	options: sanitizeHtml.IOptions,
) {
	const trimmed = value.trim();
	const closing = /^<\/([a-z][a-z0-9-]*)\s*>$/i.exec(trimmed);
	if (closing) {
		const tag = closing[1].toLowerCase();
		return htmlTagSet.has(tag) ? `</${tag}>` : "";
	}
	const opening = /^<([a-z][a-z0-9-]*)(?:\s[^<>]*)?>$/i.exec(trimmed);
	if (opening) {
		const tag = opening[1].toLowerCase();
		if (!htmlTagSet.has(tag)) return "";
		const safe = sanitizeHtml(`${trimmed}x</${tag}>`, options);
		const openingEnd = safe.indexOf(">");
		return safe.toLowerCase().startsWith(`<${tag}`) && openingEnd >= 0
			? safe.slice(0, openingEnd + 1)
			: "";
	}
	return sanitizeHtml(value, options);
}

function escapeHtml(value: string) {
	return value.replace(
		/[&<>"']/g,
		(char) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				char
			] ?? char,
	);
}

function plain(node: RootContent): string {
	if ("children" in node)
		return (node.children as RootContent[]).map(plain).join("");
	return "value" in node ? node.value : "";
}

async function scan(root: string, folder: string): Promise<string[]> {
	if (forbidden.test(folder)) return [];
	const path = join(root, folder);
	const stat = await lstat(path).catch((error) => {
		if (error.code === "ENOENT") return undefined;
		throw error;
	});
	if (!stat?.isDirectory() || stat.isSymbolicLink()) return [];
	const files: string[] = [];
	for (const entry of await readdir(path, { withFileTypes: true })) {
		const relative = posix.join(folder, entry.name);
		if (forbidden.test(relative) || entry.isSymbolicLink()) continue;
		if (entry.isDirectory()) files.push(...(await scan(root, relative)));
		if (entry.isFile()) files.push(relative);
	}
	return files.sort();
}

function resolvePath(
	target: string,
	origin: string,
	candidates: string[],
	note = false,
) {
	let name: string;
	try {
		name = decodeURIComponent(target).replaceAll("\\", "/");
	} catch {
		return undefined;
	}
	if (
		!name ||
		name.includes(":") ||
		Array.from(name).some((char) => char.charCodeAt(0) < 32) ||
		name.startsWith("//")
	)
		return undefined;
	if (note && !/\.md$/i.test(name)) name += ".md";
	const fromVault = posix.normalize(name.replace(/^\//, ""));
	const local = posix.normalize(posix.join(posix.dirname(origin), name));
	const localOutside = local === ".." || local.startsWith("../");
	const vaultOutside = fromVault === ".." || fromVault.startsWith("../");
	if (
		forbidden.test(local) ||
		(!vaultOutside && forbidden.test(fromVault)) ||
		localOutside
	)
		return undefined;
	const keys = name.startsWith("/")
		? [fromVault]
		: vaultOutside
			? [local]
			: [local, fromVault];
	for (const key of keys) {
		if (candidates.includes(key)) return key;
	}
	if (name.includes("/")) {
		const matches = candidates.filter((path) => path.endsWith(`/${fromVault}`));
		return matches.length === 1 ? matches[0] : undefined;
	}
	const matches = candidates.filter((path) => posix.basename(path) === name);
	return matches.length === 1 ? matches[0] : undefined;
}

function stripComments(source: string) {
	const protectedRanges: [number, number][] = [];
	function walk(node: Root | RootContent) {
		if (
			["code", "inlineCode", "math", "inlineMath"].includes(node.type) &&
			node.position
		) {
			protectedRanges.push([
				node.position.start.offset ?? 0,
				node.position.end.offset ?? 0,
			]);
			return;
		}
		if ("children" in node) (node.children as RootContent[]).forEach(walk);
	}
	walk(parse(source));
	let result = "";
	let cursor = 0;
	let start: number | undefined;
	for (const match of source.matchAll(/%%/g)) {
		const index = match.index;
		if (
			start === undefined &&
			protectedRanges.some(([lo, hi]) => index >= lo && index < hi)
		)
			continue;
		if (start === undefined) {
			result += source.slice(cursor, index);
			start = index;
		} else {
			result += source.slice(start, index + 2).replace(/[^\r\n]/g, "");
			cursor = index + 2;
			start = undefined;
		}
	}
	return start === undefined ? result + source.slice(cursor) : result;
}

function date(value: unknown, path: string) {
	const date = value instanceof Date ? value.toISOString().slice(0, 10) : value;
	if (
		typeof date !== "string" ||
		!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
		!Number.isFinite(Date.parse(date)) ||
		new Date(date).toISOString().slice(0, 10) !== date
	) {
		throw new Error(
			`${path} 的 published / updated 必须是有效的 YYYY-MM-DD 日期`,
		);
	}
	return date;
}

function fragment(nodes: RootContent[], part: string): RootContent[] {
	if (!part) return nodes;
	if (part.startsWith("^"))
		return nodes
			.filter((node) => blockId.exec(plain(node))?.[1] === part.slice(1))
			.slice(0, 1);
	const index = nodes.findIndex(
		(node) => node.type === "heading" && slug(plain(node)) === slug(part),
	);
	const heading = nodes[index];
	if (heading?.type !== "heading") return [];
	const end = nodes.findIndex(
		(node, i) =>
			i > index && node.type === "heading" && node.depth <= heading.depth,
	);
	return nodes.slice(index, end < 0 ? undefined : end);
}

export async function readVault(
	path: string,
	folder = "Blog",
	attachmentFolder = "Attachments",
	options: ImportOptions = {},
): Promise<Snapshot> {
	const root = await realpath(path);
	const imagePrefix = options.imagePrefix ?? "/img/user/";
	for (const name of [folder, attachmentFolder]) {
		if (!/^[^/\\:.][^/\\:]*$/.test(name) || forbidden.test(name))
			throw new Error("同步目录必须是 Vault 下的公开一级目录");
	}
	const scanWholeVault = options.wholeVault || options.allNotes;
	const vaultFiles = scanWholeVault ? await scan(root, "") : undefined;
	const notePaths = (vaultFiles ?? (await scan(root, folder))).filter((path) =>
		/\.md$/i.test(path),
	);
	const assetPaths = (
		vaultFiles ?? (await scan(root, attachmentFolder))
	).filter((path) => extensions.test(path));
	const snapshot: Snapshot = {
		posts: new Map(),
		assets: new Map(),
		issues: [],
	};
	const notes = new Map<string, Note>();
	const ids = new Set<string>();
	const baseSlugCounts = new Map<string, number>();
	for (const source of notePaths) {
		const base = readableSlug(posix.basename(source).replace(/\.md$/i, ""));
		const key = base.toLowerCase();
		baseSlugCounts.set(key, (baseSlugCounts.get(key) ?? 0) + 1);
	}
	const duplicateBaseSlugs = new Set(
		[...baseSlugCounts.entries()]
			.filter(([, count]) => count > 1)
			.map(([key]) => key),
	);
	const issue = (code: string, note: Note) =>
		snapshot.issues.push({ code, source: note.path });
	for (const source of notePaths) {
		const file = join(root, source);
		const stats = await lstat(file);
		if (stats.size > textLimit) throw new Error(`笔记超过大小上限：${source}`);
		const raw = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
		const hasFrontmatter = /^---[ \t]*\r?\n/.test(raw);
		if (!hasFrontmatter && !options.allNotes) continue;
		const { data, content }: { data: Record<string, unknown>; content: string } = hasFrontmatter
			? matter(raw)
			: { data: {}, content: raw };
		if (
			data["excalidraw-plugin"] !== undefined ||
			/\.(?:excalidraw|drawio)\.md$/i.test(source)
		)
			continue;
		const isPublishable = options.publisher
			? data["pub-blog"] === true && data.publish !== false
			: data.publish === true ||
				(options.allNotes && data.publish === undefined);
		if (!isPublishable || (data.draft !== undefined && data.draft !== false))
			continue;
		const titleId = posix.basename(source).replace(/\.md$/i, "");
		const title =
			typeof data.title === "string" && data.title.trim()
				? data.title
				: options.allNotes
					? titleId
					: "";
		if (!title) throw new Error("缺少 title：".concat(source));
		const generatedSlug = noteSlug(source, duplicateBaseSlugs);
		let id = data.slug ?? generatedSlug;
		if (
			data.slug === undefined &&
			typeof id === "string" &&
			ids.has(id.toLowerCase())
		) {
			id += "-" + createHash("sha256").update(source).digest("hex").slice(0, 6);
		}
		if (
			typeof id !== "string" ||
			!/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(id) ||
			ids.has(id.toLowerCase())
		) {
			throw new Error("无效或重复的 slug：".concat(source));
		}
		ids.add(id.toLowerCase());
		const suppliedDate =
			data.published ??
			(options.publisher || options.allNotes ? data.publishDate : undefined);
		const fields: Fields = {
			title,
			published: date(
				suppliedDate ?? (options.allNotes ? stats.mtime : undefined),
				source,
			),
			draft: false,
		};
		if (options.allNotes && source.includes("/"))
			fields.category = source.split("/", 1)[0];
		if (source.includes("/")) fields.section = posix.dirname(source);
		if (data.updated !== undefined) fields.updated = date(data.updated, source);
		for (const field of frontmatterKeys) {
			if (data[field] === undefined) continue;
			if (
				field === "tags" &&
				Array.isArray(data[field]) &&
				data[field].every((item) => typeof item === "string")
			)
				fields[field] = data[field].map((item) => item.replace(/^#+/, ""));
			if (
				["description", "category", "type", "status"].includes(field) &&
				typeof data[field] === "string"
			)
				fields[field] = data[field];
			if (
				["featured", "pinned", "toc"].includes(field) &&
				typeof data[field] === "boolean"
			)
				fields[field] = data[field];
		}
		if (typeof data.comments === "boolean") fields.comment = data.comments;
		if (
			options.publisher &&
			typeof data.permalink === "string" &&
			/^\/[^?#:]+\/?$/.test(data.permalink)
		)
			fields.exportedPath = data.permalink.replace(/\/$/, "");
		notes.set(source, {
			path: source,
			id,
			fields,
			tree: parse(stripComments(content)),
		});
		if (typeof data.cover === "string") fields.image = data.cover;
	}

	function targetNote(target: string, note: Note) {
		if (!target) return note;
		if (options.publisher && target.startsWith("/")) {
			const route = target.replace(/\/$/, "");
			const matches = [...notes.values()].filter(
				(candidate) =>
					candidate.fields.exportedPath === route ||
					`/posts/${candidate.id}` === route,
			);
			if (matches.length === 1) return matches[0];
		}
		const result = resolvePath(target, note.path, notePaths, true);
		return result ? notes.get(result) : undefined;
	}

	async function asset(target: string, note: Note) {
		const requested =
			options.publisher && target.startsWith(imagePrefix)
				? `/${attachmentFolder}/${target.slice(imagePrefix.length)}`
				: target;
		const source = resolvePath(requested, note.path, assetPaths);
		if (!source) {
			issue("unavailable-asset", note);
			return undefined;
		}
		const file = join(root, source);
		if ((await lstat(file)).size > assetLimit) {
			issue("oversize-asset", note);
			return undefined;
		}
		const content = await readFile(file);
		const key =
			createHash("sha256").update(content).digest("hex") +
			posix.extname(source).toLowerCase();
		snapshot.assets.set(key, content);
		return `/vault-assets/${key}`;
	}

	function href(note: Note, part: string) {
		const anchor = part.startsWith("^") ? part.slice(1) : slug(part);
		return (
			"/posts/" +
			encodeURIComponent(note.id) +
			"/" +
			(part ? `#${encodeURIComponent(anchor)}` : "")
		);
	}

	function dataviewList(query: string) {
		const lines = query
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean);
		if (!lines.length || lines[0].toLowerCase() !== "list") return undefined;
		let folder = "";
		let descending = false;
		let containsPath = false;
		for (const line of lines.slice(1)) {
			if (/^from\s+(?:""|''|".*?"|'.*?')$/i.test(line)) continue;
			const where = /^where\s+file\.folder\s*=\s*["'](.*?)["']$/i.exec(line);
			if (where) {
				folder = where[1].replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
				continue;
			}
			const contains = /^where\s+contains\(\s*file\.path\s*,\s*["'](.*?)["']\s*\)$/i.exec(line);
			if (contains) {
				folder = contains[1].replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
				containsPath = true;
				continue;
			}
			const sort = /^sort\s+file\.name(?:\s+(asc|desc))?$/i.exec(line);
			if (sort) {
				descending = sort[1]?.toLowerCase() === "desc";
				continue;
			}
			return undefined;
		}
		const matches = [...notes.values()]
			.filter((candidate) => {
				const path = candidate.path.replaceAll("\\", "/").toLowerCase();
				const expected = folder.toLowerCase();
				return containsPath
					? path.includes(expected)
					: posix.dirname(candidate.path).replaceAll("\\", "/").toLowerCase() ===
							expected;
			})
			.sort((a, b) => {
				const result = posix
					.basename(a.path, ".md")
					.localeCompare(posix.basename(b.path, ".md"), "zh-Hans-CN", {
						numeric: true,
					});
				return descending ? -result : result;
			});
		return {
			type: "list",
			ordered: false,
			spread: false,
			children: matches.map((candidate) => ({
				type: "listItem",
				spread: false,
				children: [
					{
						type: "paragraph",
						children: [
							{
								type: "link",
								url: href(candidate, ""),
								children: [
									{
										type: "text",
										value:
											typeof candidate.fields.title === "string"
												? candidate.fields.title
												: posix.basename(candidate.path, ".md"),
									},
								],
							},
						],
					},
				],
			})),
		} as RootContent;
	}

	function external(url: string, media = false) {
		return media
			? /^https?:\/\//i.test(url)
			: /^(?:https?:\/\/|mailto:|#)/i.test(url);
	}

	async function transform(
		nodes: RootContent[],
		note: Note,
		chain: string[],
	): Promise<RootContent[]> {
		const output: RootContent[] = [];
		for (const original of nodes) {
			const node =
				original.type === "code" && original.lang
					? { ...original, lang: original.lang.toLowerCase() }
					: original;
			if (node.type === "code" && /^ad-[a-z][a-z-]*$/i.test(node.lang ?? "")) {
				const lines = node.value.split("\n");
				let title = "";
				let fold = "";
				while (/^(title|collapse):\s*/i.test(lines[0] ?? "")) {
					const setting = lines.shift() ?? "";
					if (setting.startsWith("title:")) title = setting.slice(6).trim();
					if (/^collapse:\s*open$/i.test(setting)) fold = "+";
					if (/^collapse:\s*(?:closed|true)$/i.test(setting)) fold = "-";
				}
				const header = `[!${node.lang?.slice(3)}]${fold} ${title}`;
				const quote = [header, ...lines].map((line) => `> ${line}`).join("\n");
				output.push(...(await transform(parse(quote).children, note, chain)));
				continue;
			}
			if (node.type === "inlineCode" && /^(?:=|dv=)\s+\S/i.test(node.value)) {
				issue("needs-export", note);
				continue;
			}
			if (node.type === "code" && node.lang === "cardlink") {
				try {
					const { data } = matter(`---\n${node.value}\n---\n`);
					if (typeof data.url === "string" && /^https?:\/\//i.test(data.url)) {
						const label =
							typeof data.title === "string" && data.title.trim()
								? data.title
								: data.url;
						const description =
							typeof data.description === "string" ? data.description.trim() : "";
						const host =
							typeof data.host === "string" && data.host.trim()
								? data.host.trim()
								: new URL(data.url).hostname;
						const imageUrl =
							typeof data.image === "string" && /^https?:\/\//i.test(data.image)
								? data.image
								: "";
						output.push({
							type: "html",
							value:
								'<div class="obsidian-link-preview"><a class="obsidian-link-card no-styling" href="' +
								escapeHtml(data.url) +
								'" target="_blank" rel="noopener noreferrer">' +
								'<span class="obsidian-link-card-body">' +
								'<span class="obsidian-link-card-title">' +
								escapeHtml(label) +
								"</span>" +
								(description
									? '<span class="obsidian-link-card-description">' +
										escapeHtml(description) +
										"</span>"
									: "") +
								'<span class="obsidian-link-card-host">' +
								escapeHtml(host) +
								"</span></span>" +
								(imageUrl
									? '<span class="obsidian-link-card-image"><img src="' +
										escapeHtml(imageUrl) +
										'" alt="" loading="lazy" referrerpolicy="no-referrer"></span>'
									: "") +
								"</a></div>",
						});
						continue;
					}
				} catch {
					// 损坏的卡片配置只影响这一张卡片。
				}
				issue("invalid-cardlink", note);
				continue;
			}
			if (node.type === "html") {
			const safe = sanitizeHtmlFragment(node.value, {
				allowedTags: [...htmlTags],
				allowedAttributes: {
					a: ["href"],
					th: ["scope"],
					details: ["open"],
					font: ["color"],
				},
				allowedSchemes: ["https", "http", "mailto"],
				allowProtocolRelative: false,
				transformTags: {
					a: (tagName, attributes): sanitizeHtml.Tag => {
						const url = attributes.href ?? "";
						const linked = url.startsWith("/")
							? targetNote(url.split("#", 1)[0], note)
							: undefined;
						return {
							tagName,
							attribs: linked
								? { href: href(linked, url.split("#", 2)[1] ?? "") }
								: external(url)
									? { href: url }
									: {},
						};
						},
				},
			});
			if (safe.trim()) output.push({ type: "html", value: safe });
			if (safe !== node.value) issue("export-html-filtered", note);
				continue;
			}
			if (
				node.type === "code" &&
				/^dataview$/i.test(node.lang ?? "")
			) {
				const list = dataviewList(node.value);
				if (list) output.push(list);
				else issue("needs-export", note);
				continue;
			}
			if (
				node.type === "code" &&
				/^(dataviewjs|tasks|templater|plantuml|chart)$/i.test(
					node.lang ?? "",
				)
			) {
				issue("needs-export", note);
				continue;
			}
			if (
				node.type === "code" &&
				node.lang === "mermaid" &&
				/%%\{|^\s*---\s*$|\bclick\s/im.test(node.value)
			) {
				issue("mermaid-config-removed", note);
				continue;
			}
			if (node.type === "code" && /^title:\s*\S/i.test(node.meta ?? "")) {
				const title = (node.meta ?? "")
					.replace(/^title:\s*/i, "")
					.trim()
					.replace(/^(["'])(.*)\1$/, "$2");
				output.push({ ...node, meta: "title=".concat(JSON.stringify(title)) });
				continue;
			}
			if (
				node.type === "definition" ||
				node.type === "link" ||
				node.type === "image"
			) {
				if (external(node.url, node.type === "image")) {
					if (node.type === "link") {
						const children = await transform(node.children, note, chain);
						output.push({
							...node,
							children: children.flatMap((child) =>
								child.type === "link"
									? child.children
									: [child as (typeof node.children)[number]],
							) as typeof node.children,
						});
					} else output.push(node);
					continue;
				}
				const [target, part = ""] = node.url.split("#", 2);
				const linked =
					node.type === "image" ? undefined : targetNote(target, note);
				const url = linked ? href(linked, part) : await asset(target, note);
				if (url && node.type === "link")
					output.push({
						...node,
						url,
						children: [{ type: "text", value: plain(node) }],
					});
				else if (url) output.push({ ...node, url });
				else if (node.type === "link")
					output.push(...(await transform(node.children, note, chain)));
				continue;
			}
			if (node.type === "text") {
				let cursor = 0;
				for (const match of node.value.matchAll(wiki)) {
					const before = node.value.slice(cursor, match.index);
					if (before) output.push({ type: "text", value: before });
					cursor = match.index + match[0].length;
					if (match[3]) {
						output.push({
							type: "html",
							value: `<mark>${escapeHtml(match[3])}</mark>`,
						});
						continue;
					}
					const [address, label] = match[2].split("|", 2);
					const [target, part = ""] = address.split("#", 2);
					const linked = targetNote(target.trim(), note);
					if (
						linked &&
						(!part || fragment(linked.tree.children, part).length)
					) {
						output.push({
							type: "link",
							url: href(linked, part),
							children: [{ type: "text", value: label ?? address }],
						});
					} else if (extensions.test(target)) {
						const url = await asset(target, note);
						if (url && match[1] && image.test(target)) {
							const size = /^([1-9]\d{0,3})(?:x([1-9]\d{0,3}))?$/.exec(
								label ?? "",
							);
							const width = size ? ` width="${size[1]}"` : "";
							const height = size?.[2] ? ` height="${size[2]}"` : "";
							output.push({
								type: "html",
								value:
									'<img src="' +
									url +
									'" alt="' +
									escapeHtml(
										size
											? posix.basename(target)
											: (label ?? posix.basename(target)),
									) +
									'"' +
									width +
									height +
									' loading="lazy">',
							});
						} else if (url) {
							output.push({
								type: "link",
								url,
								children: [
									{ type: "text", value: label ?? posix.basename(target) },
								],
							});
						}
					} else {
						issue("unavailable-note", note);
						if (!match[1] && label) output.push({ type: "text", value: label });
					}
				}
				if (cursor < node.value.length)
					output.push({ type: "text", value: node.value.slice(cursor) });
				continue;
			}
			if (
				node.type === "paragraph" &&
				node.children.length === 1 &&
				node.children[0].type === "text"
			) {
				const embed = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(
					node.children[0].value,
				);
				if (embed && /\.(?:excalidraw|drawio)(?:\.md)?$/i.test(embed[1])) {
					const exported = `${embed[1].replace(/\.md$/i, "")}.png`;
					const url = await asset(exported, note);
					if (url)
						output.push({
							type: "paragraph",
							children: [{ type: "image", url, alt: posix.basename(embed[1]) }],
						});
					continue;
				}
				if (embed && !extensions.test(embed[1])) {
					const [target, part = ""] = embed[1].split("#", 2);
					const linked = targetNote(target.trim(), note);
					const section = linked ? fragment(linked.tree.children, part) : [];
					if (!linked || !section.length) issue("unavailable-note", note);
					else if (chain.includes(linked.path) || chain.length >= 6)
						issue("embed-cycle", note);
					else
						output.push(
							...(await transform(section, linked, [...chain, linked.path])),
						);
					continue;
				}
			}
			if (
				node.type === "blockquote" &&
				node.children[0]?.type === "paragraph"
			) {
				const first = node.children[0];
				const marker = first.children[0];
				const callout =
					marker?.type === "text"
						? /^\[!([a-z]+)\]([-+]?)[ \t]*([^\n]*)(?:\n|$)/i.exec(marker.value)
						: null;
				if (callout && marker.type === "text") {
					const [, kind, fold, title] = callout;
					const rest = marker.value.slice(callout[0].length);
					const children = [
						...(rest ? [{ ...marker, value: rest }] : []),
						...first.children.slice(1),
					];
					const body = children.length
						? [{ ...first, children }, ...node.children.slice(1)]
						: node.children.slice(1);
					const tag = fold ? "details" : "aside";
					const label = fold ? "summary" : "strong";
					output.push({
						type: "html",
						value:
							"<" +
							tag +
							' class="obsidian-callout callout-' +
							kind.toLowerCase() +
							'"' +
							(fold === "+" ? " open" : "") +
							"><" +
							label +
							">" +
							escapeHtml(title || kind) +
							"</" +
							label +
							">",
					});
					output.push(...(await transform(body, note, chain)));
					output.push({ type: "html", value: `</${tag}>` });
					continue;
				}
			}
			if ("children" in node) {
				let children = node.children as RootContent[];
				const last = children.at(-1);
				const block =
					node.type === "paragraph" && last?.type === "text"
						? blockId.exec(last.value)
						: null;
				if (block && last?.type === "text") {
					children = [
						...children.slice(0, -1),
						{ ...last, value: last.value.slice(0, block.index) },
					];
				}
				const converted = await transform(children, note, chain);
				if (block && chain.length === 1)
					converted.push({
						type: "html",
						value: `<span id="${block[1]}"></span>`,
					});
				if (node.type !== "paragraph" || converted.length)
					output.push({ ...node, children: converted } as RootContent);
			} else output.push(node);
		}
		return output;
	}

	for (const note of notes.values()) {
		const cover = note.fields.image;
		if (typeof cover === "string") {
			const target =
				/^!?\[\[([^|\]]+)(?:\|[^\]]*)?\]\]$/.exec(cover)?.[1] ?? cover;
			const url = image.test(target) ? await asset(target, note) : undefined;
			if (url) note.fields.image = url;
			else delete note.fields.image;
		}
		const body = markdown(
			await transform(note.tree.children, note, [note.path]),
		);
		const fields = Object.entries(note.fields)
			.filter(([key]) => key !== "exportedPath")
			.map(
				([key, value]) =>
					key +
					": " +
					(key === "published" || key === "updated"
						? value
						: JSON.stringify(value)),
			)
			.join("\n");
		snapshot.posts.set(`${note.id}.md`, `---\n${fields}\n---\n\n${body}`);
	}
	return snapshot;
}
