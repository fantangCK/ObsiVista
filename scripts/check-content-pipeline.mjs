import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { parse } from "node-html-parser";

const FIXTURE_PAGE = "dist/posts/content-pipeline-fixture/index.html";

function findLink(root, href) {
	return root
		.querySelectorAll("a")
		.find((link) => link.getAttribute("href") === href);
}

function assertRenderedFixture(root, label) {
	const html = root.toString();
	assert.match(html, /data-content-pipeline-fixture/);
	assert.match(html, /This panel is rendered by an imported Astro component/);
	assert.match(html, /This live expression counts 3 topics/);
	assert.ok(root.querySelector(".admonition"), `${label} is missing its callout`);
	assert.ok(root.querySelector(".card-wiki-link"), `${label} is missing its Wiki card`);
	assert.ok(root.querySelector("math"), `${label} is missing MathML`);
	assert.ok(root.querySelector(".rehype-code-group"), `${label} is missing its code group`);
	assert.ok(root.querySelector(".wlc-cover-image"), `${label} is missing its Wiki cover`);
	assert.ok(
		root.querySelector(".markdown-image-caption"),
		`${label} is missing its image caption`,
	);
	const prose = parse(html);
	prose.querySelectorAll("pre,code,script,style").forEach((node) => {
		node.remove();
	});
	assert.doesNotMatch(
		prose.textContent,
		/import ContentPipelineFixture|<ContentPipelineFixture|:::note|\[\[guide/,
	);

	const wikiCard = root.querySelector(".card-wiki-link");
	assert.equal(
		wikiCard.querySelectorAll("a").length,
		0,
		`${label} nests a link in its Wiki card`,
	);

	const internal = findLink(root, "https://mizuki.mysqil.com/about/");
	assert.equal(internal?.getAttribute("data-content-link-kind"), "internal");
	assert.equal(internal?.getAttribute("target"), undefined);
	const external = findLink(root, "https://example.com/reference");
	assert.equal(external?.getAttribute("data-content-link-kind"), "external");
	assert.equal(external?.getAttribute("target"), "_blank");

	const wikiCover = root.querySelector(".wlc-cover-image");
	assert.match(wikiCover.getAttribute("src"), /^\/_astro\//);
	assert.match(wikiCover.getAttribute("srcset"), /160w/);
	assert.match(wikiCover.getAttribute("srcset"), /320w/);
	assert.match(wikiCover.getAttribute("srcset"), /480w/);
}

assertRenderedFixture(parse(await readFile(FIXTURE_PAGE, "utf8")), "page");

console.log("Content pipeline build output verified.");
