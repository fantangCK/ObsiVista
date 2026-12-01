import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { readVault } from "./vault.ts";

const root = fileURLToPath(
	new URL("../../tests/fixtures/vault/", import.meta.url),
);

test("converts public notes and restricts links, embeds, and attachments", async () => {
	const snapshot = await readVault(root);
	assert.deepEqual([...snapshot.posts.keys()].sort(), [
		"entry.md",
		"second.md",
	]);
	const entry = snapshot.posts.get("entry.md") ?? "";
	assert.match(entry, /\/posts\/second\/#公开章节|\/posts\/second\/#%E5/);
	assert.match(entry, /<mark>高亮<\/mark>/);
	assert.match(entry, /<details/);
	assert.match(entry, /公开段落/);
	assert.match(entry, /width="300" height="200"/);
	assert.match(entry, /\[\[代码示例\]\]/);
	assert.doesNotMatch(
		entry,
		/内部备注|私密正文|<script|javascript:|泄露附件|隐藏查询/,
	);
	assert.equal(snapshot.assets.size, 1);
	assert.ok(snapshot.issues.some((issue) => issue.code === "unavailable-note"));
	assert.ok(snapshot.issues.some((issue) => issue.code === "embed-cycle"));
	assert.ok(snapshot.issues.some((issue) => issue.code === "needs-export"));
});

test("imports Blog Publisher output and static Obsidian plugin results", async () => {
	const exported = fileURLToPath(
		new URL("../../tests/fixtures/publisher/", import.meta.url),
	);
	const snapshot = await readVault(exported, "Blog", "Attachments", {
		publisher: true,
	});
	assert.deepEqual([...snapshot.posts.keys()].sort(), [
		"other.md",
		"plugin-export.md",
	]);
	const article = snapshot.posts.get("plugin-export.md") ?? "";
	assert.match(article, /<td>查询输出<\/td>/);
	assert.match(article, /\/posts\/other\//);
	assert.match(article, /<details[^>]+><summary>提示块<\/summary>/);
	assert.match(article, /<div class="obsidian-link-preview"><a class="obsidian-link-card\b/);
	assert.match(article, /obsidian-link-card-title">出处/);
	assert.match(article, /obsidian-link-card-host">example\.org/);
	assert.doesNotMatch(article, /<script|alert\(|img\/user/);
	assert.equal(snapshot.assets.size, 1);
	assert.equal((await readVault(exported)).posts.size, 0);
});

test("publishes marked notes in the existing Vault layout with plugin formatting", async (t) => {
	const vault = await mkdtemp(join(tmpdir(), "obsivista-vault-"));
	t.after(() => rm(vault, { recursive: true, force: true }));
	const metadata =
		"---\ntitle: 学习笔记\nslug: study\npublished: 2026-11-28\npublish: true\n---\n";
	for (const folder of ["计算机/附件", "模板", "Private", ".obsidian"]) {
		await mkdir(join(vault, folder), { recursive: true });
	}
	const code = "\x60\x60\x60";
	const body = [
		"![[图.png]]",
		"![相对路径](附件/图.png)",
		"![[草稿]]",
		`${code}ad-info\ntitle: 注意\n说明内容\n${code}`,
		`${code}Java title: 代码示例\nint main() {}\n${code}`,
		"<font color=\"#2DC26B\">彩色</font> 和 <sub>注释</sub>",
		"查询结果：\x60= this.file.name\x60",
	].join("\n\n");
	await writeFile(join(vault, "计算机/笔记.md"), metadata + body);
	await writeFile(join(vault, "计算机/草稿.md"), "私密内容");
	await writeFile(join(vault, "计算机/附件/图.png"), "fixture");
	for (const folder of ["模板", "Private", ".obsidian"]) {
		await writeFile(join(vault, folder, "忽略.md"), `${metadata}不应发布`);
	}
	assert.equal((await readVault(vault)).posts.size, 0);
	const snapshot = await readVault(vault, undefined, undefined, {
		wholeVault: true,
	});
	assert.deepEqual([...snapshot.posts.keys()], ["study.md"]);
	assert.equal(snapshot.assets.size, 1);
	const article = snapshot.posts.get("study.md") ?? "";
	assert.match(article, /代码示例/);
	assert.match(article, /java title="代码示例"/);
	assert.match(article, /callout-info/);
	assert.match(article, /<font color="#2DC26B">彩色<\/font>/);
	assert.match(article, /<sub>注释<\/sub>/);
	assert.doesNotMatch(article, /私密内容|不应发布|this\.file\.name/);
	assert.ok(snapshot.issues.some((issue) => issue.code === "needs-export"));
});

test("whole-library export includes unmarked notes and honors explicit exclusions", async (t) => {
	const vault = await mkdtemp(join(tmpdir(), "obsivista-all-notes-"));
	t.after(() => rm(vault, { recursive: true, force: true }));
	for (const folder of ["计算机", "人文", "模板", "Private", ".obsidian"]) {
		await mkdir(join(vault, folder));
	}
	await mkdir(join(vault, "归档/Asset/PDF"), { recursive: true });
	await writeFile(
		join(vault, "计算机/笔记.md"),
		"[[人文/笔记]]\n\n[速查表](../归档/Asset/PDF/速查表.pdf)",
	);
	await writeFile(join(vault, "人文/笔记.md"), "原始笔记");
	await writeFile(join(vault, "归档/Asset/PDF/速查表.pdf"), "fixture");
	for (const file of [
		"模板/笔记.md",
		"Private/笔记.md",
		".obsidian/笔记.md",
		"计算机/图.excalidraw.md",
	]) {
		await writeFile(join(vault, file), "隐藏内容");
	}
	await writeFile(
		join(vault, "计算机/私有.md"),
		"---\npublish: false\n---\n隐藏内容",
	);
	await writeFile(
		join(vault, "计算机/草稿.md"),
		"---\ndraft: true\n---\n隐藏内容",
	);
	const snapshot = await readVault(vault, undefined, undefined, {
		allNotes: true,
	});
	assert.equal(snapshot.posts.size, 2);
	const first =
		[...snapshot.posts.values()].find((post) =>
			post.includes('category: "计算机"'),
		) ?? "";
	assert.match(first, /title: "笔记"/);
	assert.match(first, /published: \d{4}-\d{2}-\d{2}/);
	assert.match(first, /\/posts\/%E4%BA%BA%E6%96%87-%E7%AC%94%E8%AE%B0\//);
	assert.match(first, /\/vault-assets\/[a-f0-9]{64}\.pdf/);
	assert.equal(snapshot.assets.size, 1);
	assert.doesNotMatch([...snapshot.posts.values()].join("\n"), /隐藏内容/);
	assert.deepEqual(
		snapshot.posts,
		(await readVault(vault, undefined, undefined, { allNotes: true })).posts,
	);
});

test("renders common Dataview list queries as static note links", async (t) => {
	const vault = await mkdtemp(join(tmpdir(), "obsivista-dataview-"));
	t.after(() => rm(vault, { recursive: true, force: true }));
	await mkdir(join(vault, "计算机/人工智能"), { recursive: true });
	const code = "\x60\x60\x60";
	await writeFile(
		join(vault, "计算机/人工智能-目录.md"),
		[
			"> [!example]+ 人工智能",
			"> " + code + "dataview",
			"> list",
			"> from \"\"",
			"> where file.folder = \"计算机/人工智能\"",
			"> sort file.name",
			"> " + code,
		].join("\n"),
	);
	await writeFile(join(vault, "计算机/人工智能/2-反向传播.md"), "第二课");
	await writeFile(join(vault, "计算机/人工智能/1-神经网络.md"), "第一课");
	await writeFile(join(vault, "计算机/Cpp.md"), "不应出现");
	const snapshot = await readVault(vault, undefined, undefined, {
		allNotes: true,
	});
	const index = [...snapshot.posts.values()].find((post) =>
		post.includes('title: "人工智能-目录"'),
	) ?? "";
	const first = index.indexOf("1-神经网络");
	const second = index.indexOf("2-反向传播");
	assert.ok(first >= 0 && second > first);
	assert.match(index, /\/posts\/1-%E7%A5%9E%E7%BB%8F%E7%BD%91%E7%BB%9C\//);
	assert.doesNotMatch(index, /不应出现|needs-export/);
});

test("publishes draw.io and Excalidraw PNG previews through the attachment boundary", async (t) => {
	const vault = await mkdtemp(join(tmpdir(), "obsivista-diagram-previews-"));
	t.after(() => rm(vault, { recursive: true, force: true }));
	for (const folder of ["Blog", "Attachments", "Private"]) {
		await mkdir(join(vault, folder));
	}
	await writeFile(join(vault, "Blog/Diagrams.md"), [
		"![[Architecture.drawio]]",
		"![[Flow.excalidraw.md]]",
		"![[Private/Hidden.drawio]]",
	].join("\n\n"));
	await writeFile(join(vault, "Blog/Flow.excalidraw.md"), "excalidraw source");
	await writeFile(join(vault, "Attachments/Architecture.drawio"), "raw drawio source");
	await writeFile(join(vault, "Attachments/Architecture.drawio.png"), "drawio preview");
	await writeFile(join(vault, "Attachments/Flow.excalidraw.png"), "excalidraw preview");
	await writeFile(join(vault, "Private/Hidden.drawio.png"), "private preview");
	const snapshot = await readVault(vault, undefined, undefined, { allNotes: true });
	assert.equal(snapshot.posts.size, 1);
	const [article] = snapshot.posts.values();
	assert.match(article, /Architecture\.drawio.*vault-assets/);
	assert.match(article, /Flow\.excalidraw.*vault-assets/);
	assert.doesNotMatch(article, /Hidden|source/);
	assert.equal(snapshot.assets.size, 2);
	assert.ok(snapshot.issues.some(({ code }) => code === "unavailable-asset"));
});
