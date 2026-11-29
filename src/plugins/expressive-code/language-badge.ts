import { addClassName, h, select } from "@expressive-code/core/hast";
import { definePlugin } from "astro-expressive-code";

const languageLabels: Record<string, string> = {
	c: "C",
	cpp: "C++",
	csharp: "C#",
	java: "Java",
	javascript: "JavaScript",
	js: "JavaScript",
	python: "Python",
	py: "Python",
	typescript: "TypeScript",
	ts: "TypeScript",
};

export function pluginLanguageBadge() {
	return definePlugin({
		name: "Language Badge",
		hooks: {
			postprocessRenderedBlock: ({ codeBlock, renderData }) => {
				const frame = renderData.blockAst;
				const header = select(".header", frame);
				if (!header || codeBlock.props.frame === "none") return;

				const language = codeBlock.language;
				const title = select(".title", header);
				if (!title && (!language || /^(text|plaintext|txt)$/.test(language))) {
					return;
				}

				const label = Object.hasOwn(languageLabels, language)
					? languageLabels[language]
					: language.toUpperCase();
				if (!title) {
					header.children.push(h("span.title", label));
					addClassName(frame, "has-title");
				} else if (title.children.length === 0 && label) {
					title.children.push({ type: "text", value: label });
				}

				addClassName(header, "code-block-header");
				const logo = select(".ec-lang-logo", frame);
				if (logo) {
					frame.children = frame.children.filter((child) => child !== logo);
					logo.properties.ariaHidden = "true";
					header.children.unshift(logo);
				}
			},
		},
	});
}
