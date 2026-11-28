import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { APIRoute, GetStaticPaths } from "astro";

const roots = [
	"published/assets",
	"published-plugin/assets",
	"published-all/assets",
].map((directory) => resolve(directory));
const namePattern =
	/^[a-f0-9]{64}\.(png|jpe?g|webp|avif|gif|mp4|webm|mp3|ogg|pdf|glb)$/;
const types: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	avif: "image/avif",
	gif: "image/gif",
	mp4: "video/mp4",
	webm: "video/webm",
	mp3: "audio/mpeg",
	ogg: "audio/ogg",
	pdf: "application/pdf",
	glb: "model/gltf-binary",
};

export const getStaticPaths: GetStaticPaths = async () => {
	const files = new Map<string, string>();
	for (const root of roots) {
		const entries = await readdir(root, { withFileTypes: true }).catch(
			(error) => {
				if (error.code === "ENOENT") return [];
				throw error;
			},
		);
		for (const entry of entries) {
			if (entry.isFile() && namePattern.test(entry.name))
				files.set(entry.name, root);
		}
	}
	return [...files].map(([file, root]) => ({
		params: { file },
		props: { root },
	}));
};

export const GET: APIRoute = async ({ params, props }) => {
	const file = params.file ?? "";
	const match = namePattern.exec(file);
	if (!match || !roots.includes(props.root))
		return new Response(null, { status: 404 });
	const content = await readFile(resolve(props.root, file));
	return new Response(new Uint8Array(content), {
		headers: {
			"Content-Type": types[match[1]],
			"X-Content-Type-Options": "nosniff",
		},
	});
};
