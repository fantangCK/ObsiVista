import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readVault } from "../packages/obsidian-compat/vault.ts";

const project = fileURLToPath(new URL("../", import.meta.url));
const mode = process.argv[2];
const args = process.argv.slice(3);
const publisher = args.includes("--publisher");
const allNotes = args.includes("--all-notes");
const wholeVault = allNotes || args.includes("--whole-vault");
if (publisher && wholeVault) throw new Error("--publisher 和 --whole-vault 不能同时使用");
if (publisher && !args.some(arg => !arg.startsWith("--"))) throw new Error("请提供 Blog Publisher 导出目录");
const vault = args.find(arg => !arg.startsWith("--")) ?? process.env.OBSIDIAN_VAULT ??
  (process.platform === "win32" ? "E:/ProgramProject/Obsidian" : "");
if (!vault) throw new Error("请通过 OBSIDIAN_VAULT 或命令参数提供 Vault 路径");

const snapshot = await readVault(vault, publisher ? "Blog" : process.env.OBSIDIAN_BLOG_DIR, publisher ? "Attachments" : process.env.OBSIDIAN_ATTACHMENTS_DIR, { publisher, wholeVault, allNotes, imagePrefix: process.env.OBSIDIAN_PUBLISHER_IMAGE_PREFIX });
console.log(JSON.stringify({
  notes: snapshot.posts.size,
  assets: snapshot.assets.size,
  issues: snapshot.issues,
}, null, 2));
if (args.includes("--strict") && snapshot.issues.length) process.exitCode = 1;
if (mode === "sync" && !process.exitCode) {
  const destination = join(project, publisher ? "published-plugin" : allNotes ? "published-all" : "published");
  const work = await mkdtemp(join(project, ".vault-sync-"));
  const staged = join(work, "next");
  const backup = join(work, "previous");
  const lock = join(project, ".vault-sync.lock");
  let locked = false;
  let preserveBackup = false;
  try {
    await mkdir(join(staged, "posts"), { recursive: true });
    await mkdir(join(staged, "assets"));
    await writeFile(join(staged, "posts", ".gitkeep"), "");
    for (const [name, content] of snapshot.posts) await writeFile(join(staged, "posts", name), content);
    for (const [name, content] of snapshot.assets) await writeFile(join(staged, "assets", name), content);
    await mkdir(lock);
    locked = true;
    const hadSnapshot = await rename(destination, backup).then(() => true, error => {
      if (error.code === "ENOENT") return false;
      throw error;
    });
    try {
      await rename(staged, destination);
    } catch (error) {
      if (hadSnapshot) {
        preserveBackup = true;
        await rename(backup, destination);
        preserveBackup = false;
      }
      throw error;
    }
  } finally {
    if (locked) await rm(lock, { recursive: true });
    if (!preserveBackup) await rm(work, { recursive: true, force: true });
  }
}
