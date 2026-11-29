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
const iconAliases = new Map([
	["cpp", "cplusplus"],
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

				const icon = info && iconsBySlug.get(iconAliases.get(id) ?? id);
				const color = codeBlock.metaOptions.getString("badge-color") ?? logo.color;
				const fill = color === "original" && icon
					? `#${icon.hex}`
					: color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
						? color
						: "currentColor";
				const graphic = icon
					? s("svg", { viewBox: "0 0 24 24", fill }, s("path", { d: icon.path }))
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
