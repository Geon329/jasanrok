import { mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync, statSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dir, "..");
const outZip = resolve(root, "..", "자산록_배포용.zip");
const stageRoot = join(tmpdir(), `jasanrok-dist-${Date.now()}`);
const stageDir = join(stageRoot, "자산록");

const files = [
  "읽어주세요.txt",
  "자산록 실행.bat",
  "자산록 실행 (Mac).command",
  "package.json",
  "server.js",
  "db.js",
  "brokers.js",
  "calculations.js",
  "README.md",
  "DESIGN.md",
  "APP_UI_FRAMEWORK.md",
  ".gitignore",
  "public/index.html",
  "public/style.css",
  "public/app.js",
  "samples/kiwoom.csv",
  "samples/korea-investment.csv",
  "samples/nh.csv",
  "tests/calculations.test.js",
  "tests/settings.test.js"
];

rmSync(stageRoot, { recursive: true, force: true });
rmSync(outZip, { force: true });

// Normalize line endings in source launchers too
const batPath = join(root, "자산록 실행.bat");
writeFileSync(batPath, readFileSync(batPath, "utf8").replace(/\r?\n/g, "\r\n"), "utf8");
const macPath = join(root, "자산록 실행 (Mac).command");
writeFileSync(macPath, readFileSync(macPath, "utf8").replace(/\r?\n/g, "\n"), "utf8");

for (const rel of files) {
  const dest = join(stageDir, rel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(root, rel), dest);
}

const proc = Bun.spawnSync([
  "powershell",
  "-NoProfile",
  "-Command",
  `Compress-Archive -LiteralPath '${stageDir}' -DestinationPath '${outZip}' -CompressionLevel Optimal -Force`
]);

rmSync(stageRoot, { recursive: true, force: true });

if (proc.exitCode !== 0) {
  console.error(proc.stderr.toString());
  process.exit(proc.exitCode);
}

const sizeKb = (statSync(outZip).size / 1024).toFixed(1);
console.log(`Created ${outZip} (${sizeKb} KB, ${files.length} files)`);
