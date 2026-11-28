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
