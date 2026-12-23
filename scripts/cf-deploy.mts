import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPENNEXT_CLI = path.join(ROOT, "node_modules", "@opennextjs", "cloudflare", "dist", "cli", "index.js");
const WRANGLER_CLI = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");

// Variables de runtime que necesita el Worker. Las credenciales de sync (IG_*, R2_*)
// no se suben: se usan solo en local para generar los JSON versionados y subir medios.
const RUNTIME_SECRETS = [
  "PRICES_CSV_URL",
  "PRICES_SHEET_ID",
  "PRICES_SHEET_GID",
  "INDICATORS_SHEET_ID",
  "INDICATORS_SHEET_TABS",
  "INDICATORS_SOURCE",
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD_HASH",
  "ADMIN_SESSION_SECRET",
  "ADMIN_PATH",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY",
];

function run(args: string[], env: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(process.execPath, args, { cwd: ROOT, env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(args[0] ?? "node")} terminó con código ${result.status ?? "desconocido"}`);
}

function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walkFiles(full));
    else files.push(full);
  }
  return files;
}

function parseEnvFile(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const values: Record<string, string> = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = raw.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value) values[match[1]] = value;
  }
  return values;
}

function stripJsoncComments(raw: string): string {
  return raw.replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (match) =>
    match.startsWith('"') ? match : "",
  );
}

function cacheBucket(): { bucket: string; prefix: string } {
  const raw = readFileSync(path.join(ROOT, "wrangler.jsonc"), "utf8");
  const config = JSON.parse(stripJsoncComments(raw)) as {
    r2_buckets?: { binding?: string; bucket_name?: string }[];
  };
  const binding = config.r2_buckets?.find((item) => item.binding === "NEXT_INC_CACHE_R2_BUCKET");
  if (!binding?.bucket_name) throw new Error("No se encontró el binding NEXT_INC_CACHE_R2_BUCKET en wrangler.jsonc");
  return { bucket: binding.bucket_name, prefix: process.env.NEXT_INC_CACHE_R2_PREFIX || "incremental-cache" };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// OpenNext en Windows puede colgarse al poblar la caché R2 con workerd remoto.
// Subimos los archivos con `wrangler r2 object put`, calculando las mismas claves que
// usa @opennextjs/cloudflare (computeCacheKey en api/overrides/internal.js).
async function uploadIncrementalCache(): Promise<void> {
  const cacheDir = path.join(ROOT, ".open-next", "cache");
  const files = walkFiles(cacheDir);
  if (files.length === 0) {
    console.log("[cf-deploy] sin entradas de caché para subir");
    return;
  }
  const { bucket, prefix } = cacheBucket();
  const env = { ...process.env, WRANGLER_HIDE_BANNER: "true" };
  let uploaded = 0;
  for (const fullPath of files) {
    const relative = path.relative(cacheDir, fullPath).split(path.sep).join("/");
    let buildId: string | undefined;
    let keyParts: string[];
    let cacheType: "cache" | "fetch";
    if (relative.startsWith("__fetch/")) {
      const parts = relative.slice("__fetch/".length).split("/");
      [buildId, ...keyParts] = parts;
      cacheType = "fetch";
    } else if (relative.endsWith(".cache")) {
      [buildId, ...keyParts] = relative.slice(0, -".cache".length).split("/");
      cacheType = "cache";
    } else {
      continue;
    }
    if (!buildId || keyParts.length === 0) continue;
    const cacheKey = `/${keyParts.join("/")}`;
    const hash = createHash("sha256").update(cacheKey).digest("hex");
    const objectKey = `${prefix}/${buildId}/${hash}.${cacheType}`.replace(/\/+/g, "/");
    let lastError = "";
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const result = spawnSync(
        process.execPath,
        [WRANGLER_CLI, "r2", "object", "put", `${bucket}/${objectKey}`, "--file", fullPath, "--remote"],
        { cwd: ROOT, env, encoding: "utf8" },
      );
      if (result.status === 0) {
        lastError = "";
        break;
      }
      lastError = result.stderr || result.stdout || `HTTP/código ${result.status ?? "desconocido"}`;
      if (attempt < maxAttempts) {
        const delayMs = 500 * 2 ** (attempt - 1);
        console.warn(`[cf-deploy] reintento ${attempt}/${maxAttempts - 1} para ${objectKey} en ${delayMs}ms`);
        await sleep(delayMs);
      }
    }
    if (lastError) {
      throw new Error(`No se pudo subir ${objectKey} a R2:\n${lastError}`);
    }
    uploaded += 1;
    console.log(`[cf-deploy] caché R2 ${uploaded}/${files.length}: ${objectKey}`);
  }
}

let activeSecretsDir: string | null = null;

function cleanupSecretsDir(): void {
  if (!activeSecretsDir) return;
  const dir = activeSecretsDir;
  activeSecretsDir = null;
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors during process exit.
  }
}

process.on("exit", cleanupSecretsDir);
process.on("SIGINT", () => {
  cleanupSecretsDir();
  process.exit(130);
});
process.on("SIGTERM", () => {
  cleanupSecretsDir();
  process.exit(143);
});

function writeSecretsFile(): string | null {
  const env = parseEnvFile(path.join(ROOT, ".env.local"));
  const secrets: Record<string, string> = {};
  for (const key of RUNTIME_SECRETS) {
    if (env[key]) secrets[key] = env[key];
  }
  if (Object.keys(secrets).length === 0) {
    console.warn("[cf-deploy] .env.local sin variables de runtime; se despliega sin actualizar secrets");
    return null;
  }
  const dir = mkdtempSync(path.join(os.tmpdir(), "radazpc-secrets-"));
  activeSecretsDir = dir;
  const file = path.join(dir, "secrets.json");
  writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
  console.log(`[cf-deploy] secrets a cargar: ${Object.keys(secrets).join(", ")}`);
  return file;
}

async function main(): Promise<void> {
  console.log("[cf-deploy] 1/3 build OpenNext");
  run([OPENNEXT_CLI, "build"]);

  console.log("[cf-deploy] 2/3 poblar caché incremental en R2");
  await uploadIncrementalCache();

  console.log("[cf-deploy] 3/3 deploy del Worker");
  const secretsFile = writeSecretsFile();
  try {
    const args = [WRANGLER_CLI, "deploy"];
    if (secretsFile) args.push("--secrets-file", secretsFile);
    run(args, { ...process.env, OPEN_NEXT_DEPLOY: "true", WRANGLER_HIDE_BANNER: "true" });
  } finally {
    cleanupSecretsDir();
  }
}

main().catch((error: unknown) => {
  cleanupSecretsDir();
  console.error(`[cf-deploy] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
