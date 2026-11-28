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

const forbidden = /(?:^|\/)(?:private|templates|\.[^/]+)(?:\/|$)/i;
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

type Fields = Record<string, unknown>;
type Note = { path: string; id: string; fields: Fields; tree: Root };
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
	if (
		[fromVault, local].some((path) => forbidden.test(path)) ||
		local.startsWith("../")
	)
		return undefined;
	for (const key of name.startsWith("/") ? [fromVault] : [local, fromVault]) {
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
): Promise<Snapshot> {
	const root = await realpath(path);
	for (const name of [folder, attachmentFolder]) {
		if (!/^[^/\\:.][^/\\:]*$/.test(name) || forbidden.test(name))
			throw new Error("同步目录必须是 Vault 下的公开一级目录");
	}
	const notePaths = (await scan(root, folder)).filter((path) =>
		/\.md$/i.test(path),
	);
	const assetPaths = (await scan(root, attachmentFolder)).filter((path) =>
		extensions.test(path),
	);
	const snapshot: Snapshot = {
		posts: new Map(),
		assets: new Map(),
		issues: [],
	};
	const notes = new Map<string, Note>();
	const ids = new Set<string>();
	const issue = (code: string, note: Note) =>
		snapshot.issues.push({ code, source: note.path });
	for (const source of notePaths) {
		const file = join(root, source);
		if ((await lstat(file)).size > textLimit)
			throw new Error(`笔记超过大小上限：${source}`);
		const raw = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
		if (!/^---[ \t]*\r?\n/.test(raw)) continue;
		const { data, content } = matter(raw);
		if (
			data.publish !== true ||
			(data.draft !== undefined && data.draft !== false)
		)
			continue;
		if (typeof data.title !== "string" || !data.title.trim())
			throw new Error(`缺少 title：${source}`);
		const titleId = posix.basename(source).replace(/\.md$/i, "");
		const id = data.slug ?? slug(titleId);
		if (
			typeof id !== "string" ||
			!/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(id) ||
			ids.has(id.toLowerCase())
		) {
			throw new Error(`无效或重复的 slug：${source}`);
		}
		ids.add(id.toLowerCase());
		const fields: Fields = {
			title: data.title,
			published: date(data.published, source),
			draft: false,
		};
		if (data.updated !== undefined) fields.updated = date(data.updated, source);
		for (const field of frontmatterKeys) {
			if (data[field] === undefined) continue;
			if (
				field === "tags" &&
				Array.isArray(data[field]) &&
				data[field].every((item) => typeof item === "string")
			)
				fields[field] = data[field];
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
		const result = resolvePath(target, note.path, notePaths, true);
		return result ? notes.get(result) : undefined;
	}

	async function asset(target: string, note: Note) {
		const source = resolvePath(target, note.path, assetPaths);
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
		for (const node of nodes) {
			if (node.type === "html") {
				issue("raw-html-removed", note);
				continue;
			}
			if (
				node.type === "code" &&
				/^(dataview(?:js)?|tasks|templater|plantuml|chart)$/i.test(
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
