import { spawn } from "node:child_process";
import { resolve } from "node:path";
const child = spawn(
  process.execPath,
  [
    resolve("frontend/node_modules/@playwright/test/cli.js"),
    "test",
    "tests/integration.spec.ts",
  ],
  {
    cwd: resolve("frontend"),
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, RUN_INTEGRATION_TESTS: "1" },
  },
);
child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 1));
