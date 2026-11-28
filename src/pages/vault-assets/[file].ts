import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { APIRoute, GetStaticPaths } from "astro";

const root = resolve("published/assets");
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
	const files = await readdir(root, { withFileTypes: true }).catch((error) => {
		if (error.code === "ENOENT") return [];
		throw error;
	});
	return files
		.filter((file) => file.isFile() && namePattern.test(file.name))
		.map((file) => ({ params: { file: file.name } }));
};

export const GET: APIRoute = async ({ params }) => {
	const file = params.file ?? "";
	const match = namePattern.exec(file);
	if (!match) return new Response(null, { status: 404 });
	const content = await readFile(resolve(root, file));
	return new Response(new Uint8Array(content), {
		headers: {
			"Content-Type": types[match[1]],
			"X-Content-Type-Options": "nosniff",
		},
	});
};
