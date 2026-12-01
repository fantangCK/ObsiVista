import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

const fixtureSource = await readFile(
	new URL("./fixtures/mizuki/content-pipeline-fixture.mdx", import.meta.url),
	"utf8",
);
describe("shared content pipeline fixture", () => {
	it("covers MDX, callouts, Wiki Links, code groups, math, and images", () => {
		assert.match(fixtureSource, /^import ContentPipelineFixture/m);
		assert.match(
			fixtureSource,
			/<ContentPipelineFixture label=\{componentMessage\}/,
		);
		assert.match(fixtureSource, /:::note/);
		assert.match(fixtureSource, /\[\[guide\]\]/);
		assert.match(fixtureSource, /::: code-group/);
		assert.match(fixtureSource, /\\ce\{/);
		assert.match(fixtureSource, /topics\.join\(/);
		assert.match(fixtureSource, /!\[A square demonstration image/);
	});
});
