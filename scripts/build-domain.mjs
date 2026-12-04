import { spawnSync } from "node:child_process";

const [address, ...extraArguments] = process.argv.slice(2);
const site = address && /^https:\/\//i.test(address) ? URL.parse(address) : null;

if (
	!site ||
	extraArguments.length ||
	site.username ||
	site.password ||
	/[?#]/.test(address) ||
	site.pathname.includes("//")
) {
	console.error("Usage: pnpm build:domain https://example.com/optional-path/");
	process.exit(1);
}

const build = spawnSync("pnpm run build", {
	shell: true,
	stdio: "inherit",
	env: {
		...process.env,
		SITE_URL: `${site.origin}/`,
		SITE_BASE_PATH: site.pathname.replace(/\/$/, "") || "/",
	},
});

if (build.error) console.error(build.error.message);
process.exitCode = build.status ?? 1;
