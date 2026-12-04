import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

const usage = "Usage: pnpm build [-beian] [-domain example.com[/path/]]";
const args = process.argv.slice(2).map((argument) =>
	argument === "-beian" || argument === "-domain" ? `-${argument}` : argument,
);

const env = { ...process.env };
try {
	const { values } = parseArgs({
		args,
		options: {
			beian: { type: "boolean", default: false },
			domain: { type: "string" },
		},
	});
	env.SITE_SHOW_BEIAN = values.beian ? "1" : "0";

	if (values.domain !== undefined) {
		const address = values.domain.trim();
		const site = URL.parse(address.includes("://") ? address : `https://${address}`);
		if (
			!address ||
			!site ||
			site.protocol !== "https:" ||
			site.username ||
			site.password ||
			/[?#\\]/.test(address) ||
			address.startsWith("/") ||
			site.pathname.includes("//")
		) {
			throw new Error("Provide an HTTPS address or a domain with an optional subdirectory.");
		}
		env.SITE_URL = `${site.origin}/`;
		env.SITE_BASE_PATH = site.pathname.replace(/\/$/, "") || "/";
	}
} catch (error) {
	console.error(error.message);
	console.error(usage);
	process.exit(1);
}

const build = spawnSync("pnpm run build:static", {
	shell: true,
	stdio: "inherit",
	env,
});

if (build.error) console.error(build.error.message);
process.exitCode = build.status ?? 1;
