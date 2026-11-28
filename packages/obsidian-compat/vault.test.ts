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
	assert.match(article, /\[出处\]\(https:\/\/example\.org\/article\)/);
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
		code + "ad-info\ntitle: 注意\n说明内容\n" + code,
		code + "cpp title: 代码示例\nint main() {}\n" + code,
		"查询结果：\x60= this.file.name\x60",
	].join("\n\n");
	await writeFile(join(vault, "计算机/笔记.md"), metadata + body);
	await writeFile(join(vault, "计算机/草稿.md"), "私密内容");
	await writeFile(join(vault, "计算机/附件/图.png"), "fixture");
	for (const folder of ["模板", "Private", ".obsidian"]) {
		await writeFile(join(vault, folder, "忽略.md"), metadata + "不应发布");
	}
	assert.equal((await readVault(vault)).posts.size, 0);
	const snapshot = await readVault(vault, undefined, undefined, {
		wholeVault: true,
	});
	assert.deepEqual([...snapshot.posts.keys()], ["study.md"]);
	assert.equal(snapshot.assets.size, 1);
	const article = snapshot.posts.get("study.md") ?? "";
	assert.match(article, /代码示例/);
	assert.match(article, /title="代码示例"/);
	assert.match(article, /callout-info/);
	assert.doesNotMatch(article, /私密内容|不应发布|this\.file\.name/);
	assert.ok(snapshot.issues.some((issue) => issue.code === "needs-export"));
});
