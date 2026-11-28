import type { NavBarConfig } from "../types/config";
import { LinkPreset } from "../types/config";

export const navBarConfig: NavBarConfig = {
	links: [
		LinkPreset.Home,
		{
			name: "项目经验",
			url: "/blog/printease/",
			icon: "material-symbols:work-outline",
		},
		LinkPreset.Archive,
		LinkPreset.About,
	],
};
