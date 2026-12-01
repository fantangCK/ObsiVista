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
// Redrawn from the shapes and palette used in Codeblock Customizer's headers.
const headerIcons = new Map<string, { hex: string; path: string; accent?: { hex: string; path: string } }>([
	["cpp", {
		hex: "984C93",
		path: "M14.75 7.65 C13.6 7.2 12.2 7 10.7 7 C5.35 7 2 10.9 2 16.4 C2 22.9 5.55 27 10.15 27 C12 27 13.5 26.7 14.75 26 V22.45 C13.65 23.15 12.35 23.55 10.95 23.55 C7.85 23.55 5.9 21.05 5.9 16.1 C5.9 12.65 7.95 10.4 11 10.4 C12.4 10.4 13.65 10.75 14.75 11.45 Z M17.1 12.5 H19.45 V14.85 H21.8 V17.15 H19.45 V19.5 H17.1 V17.15 H14.75 V14.85 H17.1 Z M25.3 12.5 H27.65 V14.85 H30 V17.15 H27.65 V19.5 H25.3 V17.15 H22.95 V14.85 H25.3 Z",
	}],
	["java", {
		hex: "5382A1",
		path: "M10 17c-4 1-3 3 4 3 5 0 9-.7 10-1.5-1.5 1.8-8 3.2-13 2.7-6-.5-6-3.1-1-4.2ZM11 22c-3 1 1 3 10 1.2-2.4 2-10 2.4-12 1-1.3-.9.2-1.8 2-2.2ZM10 25.5c-2 .8 3 2.4 10 .8-1.8 1.7-9 2.1-11.5.9-1.3-.6-.7-1.4 1.5-1.7ZM24 17c6-2.1 6 4.5-1 5.2 4.5-1.6 5-5.1 1-5.2ZM6 27.2c-5 3.5 16 4.4 22 0-5.4 2.7-21.4 2.5-22 0Z",
		accent: {
			hex: "E76F00",
			path: "M18 2c2 4.6-2.5 6-5 8.4-2.3 2.1-1.4 4.5 1.9 7.4-1.4-3.5-.4-4.8 2.4-7C20.8 8 22 5.2 18 2ZM23 8c-5.7 1.6-8.5 5-5.9 7.3.9.8.7 1.7.2 2.6 3.4-1.5 2.2-3.3 1.4-4.4-1.1-1.5 1.7-3.9 4.3-5.5Z",
		},
	}],
	["yaml", {
		hex: "FFE885",
		path: "M2 12.2h2.5l2.6 2.7 2.7-2.7h2.6l-7.8 7.6H2.2l3.7-3.7ZM12.7 12.2h1.8v7.6h-1.8v-5l-5 5H5.2ZM15 12.2h1.5l2.4 2.5 2.5-2.5H23v7.6h-1.5v-5l-2.6 2.6-2.4-2.5v4.9H15ZM23.5 12.2H25v6.1h3.5l1.5 1.5h-6.5Z",
	}],
	["javascript", {
		hex: "F5DE19",
		path: "M2 2h28v28H2Z",
		accent: { hex: "242424", path: "M15 13h2.5v10c0 5-5 5.5-7.4 2.7l1.6-1.8c1.6 1.8 3.3 1.4 3.3-.8ZM19 24l1.9-1.3c1.1 2.2 4.4 2.6 4.4.5 0-2-6-1.8-6-6 0-4.7 6-5.4 8.1-2l-1.9 1.2c-1-1.5-3.5-1.6-3.5.4 0 1.9 6 1.8 6 6.2 0 5.1-6.9 5.5-9 1Z" },
	}],
	["typescript", {
		hex: "3178C6",
		path: "M3 2h26l1 1v26l-1 1H3l-1-1V3Z",
		accent: { hex: "FFFFFF", path: "M7 13h11v2.5h-4.2v11h-2.6v-11H7ZM19 24l1.9-1.3c1.1 2.2 4.4 2.6 4.4.5 0-2-6-1.8-6-6 0-4.7 6-5.4 8.1-2l-1.9 1.2c-1-1.5-3.5-1.6-3.5.4 0 1.9 6 1.8 6 6.2 0 5.1-6.9 5.5-9 1Z" },
	}],
	["json", {
		hex: "F5DE19",
		path: "M12 5h-1C4 5 9 14.4 4 14.4v3.2c5 0 0 9.4 7 9.4h1v-2h-1c-3.4 0 .2-7.5-4-9 4.2-1.5.6-9 4-9h1ZM20 5h1c7 0 2 9.4 7 9.4v3.2c-5 0 0 9.4-7 9.4h-1v-2h1c3.4 0-.2-7.5 4-9-4.2-1.5-.6-9-4-9h-1Z",
	}],
	["python", {
		hex: "387EB8",
		path: "M16 2c-5 0-7 1.5-7 4.5V10h8v1.5H6c-3 0-4 2.5-4 5.5s1.2 5 4 5h3v-4c0-2.5 2-4.5 4.5-4.5H20c2 0 3-1.5 3-3.5V6.5C23 3.5 21 2 16 2ZM12.5 5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z",
		accent: {
			hex: "FFE052",
			path: "M16 30c5 0 7-1.5 7-4.5V22h-8v-1.5h11c3 0 4-2.5 4-5.5s-1.2-5-4-5h-2v1c0 2.5-2 4-4.5 4H14c-2 0-3 1.5-3 3.5v7C11 28.5 13 30 16 30Zm3.5-5.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z",
		},
	}],
	["shellscript", {
		hex: "3E6DBF",
		path: "M4 6h24l2 2v16l-2 2H4l-2-2V8Z",
		accent: { hex: "FFFFFF", path: "M7 11l1.5-1.5L15 16l-6.5 6.5L7 21l5-5ZM16 20h9v2h-9Z" },
	}],
]);
const iconAliases = new Map([
	["csharp", "dotnet"],
	["html", "html5"],
	["scss", "sass"],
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

				const headerIcon = headerIcons.get(id === "json5" || id === "jsonc" ? "json" : id);
				const icon = headerIcon ?? (info && iconsBySlug.get(iconAliases.get(id) ?? id));
				const color = codeBlock.metaOptions.getString("badge-color") ?? logo.color;
				const fill = color === "original" && icon
					? `#${icon.hex}`
					: color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
						? color
						: "currentColor";
				const graphic = icon
					? s("svg", { viewBox: headerIcon ? "0 0 32 32" : "0 0 24 24", fill }, [
							s("path", { d: icon.path }),
							...(headerIcon?.accent ? [s("path", {
								d: headerIcon.accent.path,
								fill: color === "original" ? `#${headerIcon.accent.hex}` : fill,
							})] : []),
						])
					: s("svg", { viewBox: "0 0 24 24", fill: "none", stroke: fill, strokeWidth: 1.7 },
							s("path", { d: "M8 7l-5 5 5 5m8-10 5 5-5 5m-3-13-2 16" }));
				header.children.unshift(h("span", {
					className: [
						"ec-lang-logo",
						...(headerIcon ? ["ec-lang-logo--header-icon"] : []),
						...(!icon ? ["ec-lang-logo--generic"] : []),
					],
					ariaHidden: "true",
					title: label,
				}, graphic));
			},
		},
	});
}
