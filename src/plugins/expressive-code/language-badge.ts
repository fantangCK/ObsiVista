import { addClassName, h, s, select } from "@expressive-code/core/hast";
import { definePlugin } from "astro-expressive-code";
import { bundledLanguagesInfo } from "shiki/langs";
import * as simpleIcons from "simple-icons";

import type { ExpressiveCodeConfig } from "../../types/config";

const languages = new Map(
	bundledLanguagesInfo.flatMap((language) =>
		[language.id, ...(language.aliases ?? [])].map((id) => [id, language] as const),
	),
);
const iconsBySlug = new Map(
	Object.values(simpleIcons).map((icon) => [icon.slug, icon] as const),
);
const extraAliases = new Map([
	["dotnet", "csharp"],
	["ino", "cpp"],
	["nb", "wolfram"],
]);
const noLanguage = new Set(["", "text", "plain", "plaintext", "txt", "none"]);
// Redrawn from the letter-and-plus layout shown by Codeblock Customizer.
const cppIcon = {
	hex: "984C93",
	path: "M14.75 7.65 C13.6 7.2 12.2 7 10.7 7 C5.35 7 2 10.9 2 16.4 C2 22.9 5.55 27 10.15 27 C12 27 13.5 26.7 14.75 26 V22.45 C13.65 23.15 12.35 23.55 10.95 23.55 C7.85 23.55 5.9 21.05 5.9 16.1 C5.9 12.65 7.95 10.4 11 10.4 C12.4 10.4 13.65 10.75 14.75 11.45 Z M17.1 12.5 H19.45 V14.85 H21.8 V17.15 H19.45 V19.5 H17.1 V17.15 H14.75 V14.85 H17.1 Z M25.3 12.5 H27.65 V14.85 H30 V17.15 H27.65 V19.5 H25.3 V17.15 H22.95 V14.85 H25.3 Z",
};
const iconAliases = new Map([
	["csharp", "dotnet"],
	["html", "html5"],
	["java", "openjdk"],
	["scss", "sass"],
	["shellscript", "gnubash"],
	["vue", "vuedotjs"],
]);
const defaultLogo: ExpressiveCodeConfig["languageLogo"] = {
	enable: true,
	color: "original",
};

export function pluginLanguageBadge(logo = defaultLogo) {
	return definePlugin({
		name: "Language Badge",
		hooks: {
			preprocessLanguage: ({ codeBlock }) => {
				const language = codeBlock.language.toLowerCase();
				codeBlock.language = extraAliases.get(language) ?? language;
			},
			postprocessRenderedBlock: ({ codeBlock, renderData }) => {
				const frame = renderData.blockAst;
				const header = select(".header", frame);
				if (!header || codeBlock.props.frame === "none") return;

				const language = codeBlock.language;
				const info = languages.get(language);
				const title = select(".title", header);
				if (!title && noLanguage.has(language)) return;

				const label = info?.name ?? language;
				if (!title) {
					header.children.push(h("span.title", label));
					addClassName(frame, "has-title");
				} else if (title.children.length === 0 && label) {
					title.children.push({ type: "text", value: label });
				}

				addClassName(header, "code-block-header");
				const id = info?.id ?? language;
				if (
					!logo.enable ||
					noLanguage.has(language) ||
					logo.excludedLangs?.some((excluded) => excluded === id || excluded === language) ||
					codeBlock.metaOptions.getBoolean("hide-badge")
				) {
					return;
				}

				const icon = id === "cpp"
					? cppIcon
					: info && iconsBySlug.get(iconAliases.get(id) ?? id);
				const color = codeBlock.metaOptions.getString("badge-color") ?? logo.color;
				const fill = color === "original" && icon
					? `#${icon.hex}`
					: color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
						? color
						: "currentColor";
				const graphic = icon
					? s("svg", { viewBox: id === "cpp" ? "0 0 32 32" : "0 0 24 24", fill }, s("path", { d: icon.path }))
					: s("svg", { viewBox: "0 0 24 24", fill: "none", stroke: fill, strokeWidth: 1.7 },
							s("path", { d: "M8 7l-5 5 5 5m8-10 5 5-5 5m-3-13-2 16" }));
				header.children.unshift(h("span", {
					className: icon ? ["ec-lang-logo"] : ["ec-lang-logo", "ec-lang-logo--generic"],
					ariaHidden: "true",
					title: label,
				}, graphic));
			},
		},
	});
}
