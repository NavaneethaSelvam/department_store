import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const rootDir = process.cwd();
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "pos-frontend-tests-"));

try {
  const tscBin = path.join(rootDir, "node_modules", "typescript", "bin", "tsc");
  execFileSync(process.execPath, [tscBin, "-p", "tsconfig.test.json", "--outDir", outDir], {
    cwd: rootDir,
    stdio: "inherit",
  });

  const hookFile = path.join(outDir, "_alias-hook.cjs");
  fs.writeFileSync(
    hookFile,
    `const Module = require("node:module");
const path = require("node:path");
const base = ${JSON.stringify(path.join(outDir, "src"))};
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    return origResolve.call(this, path.join(base, request.slice(2)), parent, isMain, options);
  }
  return origResolve.call(this, request, parent, isMain, options);
};
`,
    "utf8"
  );

  const testEntry = path.join(outDir, "src", "tests", "member2-frontend.test.js");
  execFileSync(process.execPath, ["--require", hookFile, "--test", testEntry], {
    cwd: rootDir,
    env: {
      ...process.env,
      NODE_PATH: path.join(rootDir, "node_modules"),
    },
    stdio: "inherit",
  });
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
