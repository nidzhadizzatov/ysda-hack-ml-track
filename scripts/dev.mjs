import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
const diagnostic = process.argv.includes("--diagnostic");
const production = process.argv.includes("--production");
if (!diagnostic && !existsSync("yandex_game_embeddings.npz")) {
  console.error(
    "Нет yandex_game_embeddings.npz рядом с recommended.py. Нужен готовый архив команды. Для проверки проводки без архива: npm run dev:diagnostic (явный режим TF-IDF).",
  );
  process.exit(1);
}
const venv = resolve(
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
);
const python = process.env.PYTHON ?? (existsSync(venv) ? venv : "python");
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid) continue;
    if (process.platform === "win32")
      spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    else {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        /* already exited */
      }
    }
  }
  setTimeout(() => process.exit(code), 500);
}
function run(command, args, cwd = process.cwd()) {
  const child = spawn(command, args, {
    stdio: "inherit",
    cwd,
    detached: process.platform !== "win32",
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONIOENCODING: "utf-8",
      ML_FEATURE_MODE: diagnostic ? "tfidf" : "cached",
    },
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) stop(code ?? 1);
  });
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
if (diagnostic)
  console.log(
    "DIAGNOSTIC TF-IDF: проверка интеграции без готовых эмбеддингов.",
  );
run(python, [
  "-m",
  "uvicorn",
  "ml_service:app",
  "--host",
  "127.0.0.1",
  "--port",
  "8000",
]);
run(process.execPath, ["--experimental-strip-types", "backend/src/server.ts"]);
let ready = false;
for (let attempt = 0; attempt < 120 && !stopping; attempt++) {
  try {
    const response = await fetch(
      `http://127.0.0.1:${process.env.API_PORT ?? "3001"}/api/health`,
      { signal: AbortSignal.timeout(1000) },
    );
    if (response.ok) {
      ready = true;
      break;
    }
  } catch {
    /* Services are starting. */
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}
if (!ready) {
  console.error("API не готово. Проверь сообщения запуска Python/Node.");
  stop(1);
} else
  run(
    process.execPath,
    [
      resolve("frontend/node_modules/next/dist/bin/next"),
      production ? "start" : "dev",
      ...(production ? [] : ["--webpack"]),
      "--hostname",
      "127.0.0.1",
      "--port",
      "3000",
    ],
    resolve("frontend"),
  );
