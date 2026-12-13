import Fastify from "fastify";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

type Profile = {
  version: 1;
  revision: number;
  id: string;
  genres: string[];
  answers: Record<string, boolean>;
  seen: string[];
  active: string | null;
  onboarded: boolean;
  events: any[];
  recommendation?: any;
  phase: "quiz" | "results";
  questionLimit: number;
  finalRecommendations?: any[];
  catalogVersion: string;
};
type Catalog = {
  catalog_version: string;
  games: any[];
  genres: { id: string; title: string }[];
  engine: string;
};
type Model = {
  catalog: () => Promise<Catalog>;
  rank: (body: any) => Promise<any>;
  map: (body: any) => Promise<any>;
};
const fresh = (id: string, version: string): Profile => ({
  version: 1,
  revision: 0,
  id,
  genres: [],
  answers: {},
  seen: [],
  active: null,
  onboarded: false,
  events: [],
  catalogVersion: version,
  phase: "quiz",
  questionLimit: 10,
});
const quizCount = (profile: Profile) =>
  profile.events.filter(
    (event) => event.type === "feedback" && event.source !== "results",
  ).length;

export async function buildServer({
  model,
  dbPath = ":memory:",
  logger = false,
}: {
  model: Model;
  dbPath?: string;
  logger?: boolean;
}) {
  const catalog = await model.catalog();
  const games = new Set(catalog.games.map((game) => game.id));
  const genres = new Set(catalog.genres.map((genre) => genre.id));
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS receipts (profile_id TEXT NOT NULL, event_id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(profile_id,event_id));",
  );
  const app = Fastify({ logger, bodyLimit: 65536 });
  app.addHook("onClose", async () => {
    db.close();
  });
  const queues = new Map<string, Promise<unknown>>();
  async function serialized<T>(
    id: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = queues.get(id) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(operation);
    queues.set(id, current);
    try {
      return await current;
    } finally {
      if (queues.get(id) === current) queues.delete(id);
    }
  }
  function read(id: string): Profile {
    const row = db.prepare("SELECT data FROM profiles WHERE id=?").get(id) as
      { data: string } | undefined;
    const p = row
      ? (JSON.parse(row.data) as Profile)
      : fresh(id, catalog.catalog_version);
    if (p.catalogVersion !== catalog.catalog_version) {
      p.answers = Object.fromEntries(
        Object.entries(p.answers).filter(([id]) => games.has(id)),
      );
      p.seen = p.seen.filter((id) => games.has(id));
      p.events = p.events.filter((event) => games.has(event.game_id));
      p.genres = p.genres.filter((id) => genres.has(id));
      if (p.active && !games.has(p.active)) p.active = null;
      p.catalogVersion = catalog.catalog_version;
      delete p.recommendation;
    }
    p.revision ??= 0;
    p.phase ??= "quiz";
    p.questionLimit ??= 10;
    if (p.phase === "quiz" && quizCount(p) >= p.questionLimit) p.active = null;
    return p;
  }
  function write(p: Profile) {
    db.prepare(
      "INSERT INTO profiles(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
    ).run(p.id, JSON.stringify(p));
  }
  function log(
    p: Profile,
    type: string,
    game_id: string,
    interested?: boolean,
  ) {
    p.events.push({
      id: randomUUID(),
      type,
      game_id,
      at: new Date().toISOString(),
      ...(interested === undefined ? {} : { interested }),
    });
  }
  const modelInput = (p: Profile) => ({
    catalog_version: catalog.catalog_version,
    profile_id: p.id,
    genres: p.genres,
    feedback: p.events
      .filter((event) => event.type === "feedback")
      .map((event) => ({
        game_id: event.game_id,
        interested: event.interested,
      })),
    seen_ids: p.seen,
  });
  async function next(p: Profile, appendResults = false) {
    const finished = quizCount(p) >= p.questionLimit;
    const result = await model.rank({
      ...modelInput(p),
      // Diversity explores taste during the quiz. The final picks must match it,
      // exactly as recommended.py builds its own final top.
      diversity: !finished,
    });
    if (
      result.catalog_version !== catalog.catalog_version ||
      !Array.isArray(result.ranking)
    )
      throw new Error("Invalid model response");
    const selected = result.ranking[0];
    if (
      new Set(result.ranking.map((item: any) => item.game_id)).size !==
        result.ranking.length ||
      result.ranking.some(
        (item: any) =>
          !games.has(item.game_id) ||
          p.seen.includes(item.game_id) ||
          !Number.isFinite(item.score),
      )
    )
      throw new Error("Invalid recommendation");
    if (!selected && p.seen.length < games.size)
      throw new Error("Unexpected empty model result");
    if (finished || !selected) {
      p.phase = "results";
      p.active = null;
      delete p.recommendation;
      const batch = result.ranking.slice(0, 5).map((item: any) => ({
        ...item,
        weights: result.weights,
        training_pairs: result.training_pairs,
      }));
      p.finalRecommendations = appendResults
        ? [...(p.finalRecommendations ?? []), ...batch]
        : batch;
      for (const item of batch) {
        p.seen.push(item.game_id);
        log(p, "impression", item.game_id);
        p.events.at(-1).source = "results";
      }
      return;
    }
    p.phase = "quiz";
    delete p.finalRecommendations;
    p.active = selected?.game_id ?? null;
    p.recommendation = selected
      ? {
          ...selected,
          weights: result.weights,
          training_pairs: result.training_pairs,
        }
      : undefined;
    if (p.active) {
      p.seen.push(p.active);
      log(p, "impression", p.active);
    }
  }
  const profileId = { type: "string", pattern: "^[a-fA-F0-9-]{36}$" };
  app.get("/api/health", async () => ({
    ok: true,
    engine: catalog.engine,
    catalog_version: catalog.catalog_version,
    games: games.size,
  }));
  app.get("/api/catalog", async () => catalog);
  app.post<{ Body: { profile_id?: string } }>(
    "/api/session",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: { profile_id: profileId },
        },
      },
    },
    async (request) => {
      const id = request.body.profile_id ?? randomUUID();
      return serialized(id, async () => {
        const p = read(id);
        if (p.onboarded && !p.active && p.phase !== "results") await next(p);
        write(p);
        return p;
      });
    },
  );
  app.post<{ Body: { profile_id: string } }>(
    "/api/map",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["profile_id"],
          properties: { profile_id: profileId },
        },
      },
    },
    async (request, reply) => {
      const id = request.body.profile_id;
      if (!db.prepare("SELECT id FROM profiles WHERE id=?").get(id))
        return reply.code(404).send({ error: "PROFILE_NOT_FOUND" });
      try {
        return await model.map(modelInput(read(id)));
      } catch (error) {
        request.log.error(error);
        return reply.code(503).send({ error: "RECOMMENDER_UNAVAILABLE" });
      }
    },
  );
  type Action = {
    profile_id: string;
    event_id: string;
    kind:
      | "onboard"
      | "genres"
      | "feedback"
      | "reset"
      | "launch"
      | "continue"
      | "more"
      | "favorite";
    game_id?: string;
    interested?: boolean;
    genres?: string[];
    question_limit?: number;
  };
  app.post<{ Body: Action }>(
    "/api/action",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["profile_id", "event_id", "kind"],
          properties: {
            profile_id: profileId,
            event_id: { type: "string", minLength: 16, maxLength: 80 },
            kind: {
              enum: [
                "onboard",
                "genres",
                "feedback",
                "reset",
                "launch",
                "continue",
                "more",
                "favorite",
              ],
            },
            game_id: { type: "string", maxLength: 40 },
            interested: { type: "boolean" },
            question_limit: { type: "integer", enum: [10, 20] },
            genres: {
              type: "array",
              maxItems: 50,
              uniqueItems: true,
              items: { type: "string", maxLength: 100 },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const body = request.body;
      return serialized(body.profile_id, async () => {
        if (
          !db.prepare("SELECT id FROM profiles WHERE id=?").get(body.profile_id)
        )
          return reply.code(404).send({ error: "PROFILE_NOT_FOUND" });
        const hash = createHash("sha256")
          .update(
            JSON.stringify([
              body.profile_id,
              body.event_id,
              body.kind,
              body.game_id ?? null,
              body.interested ?? null,
              body.genres ?? null,
              ...(body.question_limit === undefined
                ? []
                : [body.question_limit]),
            ]),
          )
          .digest("hex");
        const receipt = db
          .prepare(
            "SELECT hash FROM receipts WHERE profile_id=? AND event_id=?",
          )
          .get(body.profile_id, body.event_id) as { hash: string } | undefined;
        if (receipt) {
          if (receipt.hash !== hash)
            return reply.code(409).send({ error: "EVENT_ID_CONFLICT" });
          return read(body.profile_id);
        }
        let p = read(body.profile_id);
        if (
          (body.kind === "continue" || body.kind === "more") &&
          p.phase !== "results"
        )
          return reply.code(409).send({ error: "NOT_IN_RESULTS" });
        if (
          body.kind === "favorite" &&
          !p.finalRecommendations?.some((item) => item.game_id === body.game_id)
        )
          return reply.code(400).send({ error: "NOT_RECOMMENDED" });
        const previousRevision = p.revision;
        if (
          (body.kind === "onboard" || body.kind === "genres") &&
          (!body.genres || body.genres.some((genre) => !genres.has(genre)))
        )
          return reply.code(400).send({ error: "INVALID_GENRES" });
        if (
          (body.kind === "feedback" || body.kind === "launch") &&
          (!body.game_id || !games.has(body.game_id))
        )
          return reply.code(400).send({ error: "INVALID_GAME" });
        if (
          body.kind === "feedback" &&
          (p.active !== body.game_id || typeof body.interested !== "boolean")
        )
          return reply.code(409).send({ error: "STALE_CARD" });
        if (body.kind === "onboard" && p.onboarded)
          return reply.code(409).send({ error: "ALREADY_ONBOARDED" });
        try {
          if (body.kind === "reset") p = fresh(p.id, catalog.catalog_version);
          if (body.kind === "onboard") {
            p.genres = body.genres!;
            p.questionLimit = body.question_limit ?? 10;
            p.onboarded = true;
            await next(p);
          }
          if (body.kind === "genres") {
            p.genres = body.genres!;
            if (p.phase === "results") await next(p);
          }
          if (body.kind === "continue") {
            p.questionLimit = quizCount(p) + 10;
            p.phase = "quiz";
            delete p.finalRecommendations;
            await next(p);
          }
          if (body.kind === "more") await next(p, true);
          if (body.kind === "favorite" && p.answers[body.game_id!] !== true) {
            p.answers[body.game_id!] = true;
            log(p, "feedback", body.game_id!, true);
            p.events.at(-1).source = "results";
          }
          if (body.kind === "feedback") {
            p.answers[body.game_id!] = body.interested!;
            log(p, "feedback", body.game_id!, body.interested);
            p.active = null;
            await next(p);
          }
          if (body.kind === "launch") log(p, "launch", body.game_id!);
          p.revision = previousRevision + 1;
          db.exec("BEGIN");
          try {
            write(p);
            db.prepare(
              "INSERT INTO receipts(profile_id,event_id,hash) VALUES(?,?,?)",
            ).run(p.id, body.event_id, hash);
            db.exec("COMMIT");
          } catch (error) {
            db.exec("ROLLBACK");
            throw error;
          }
          return p;
        } catch (error) {
          request.log.error(error);
          return reply.code(503).send({
            error: "RECOMMENDER_UNAVAILABLE",
            message:
              "Сервис рекомендаций временно недоступен. Повтори действие.",
          });
        }
      });
    },
  );
  return app;
}

async function main() {
  const ml = process.env.ML_URL ?? "http://127.0.0.1:8000";
  async function call(path: string, body?: unknown) {
    const response = await fetch(ml + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error("ML HTTP " + response.status);
    return response.json();
  }
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      await call("/health");
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (!ready) throw new Error("Python ML service did not start");
  const app = await buildServer({
    model: {
      catalog: () => call("/catalog"),
      rank: (body) => call("/rank", body),
      map: (body) => call("/map", body),
    },
    dbPath: resolve(
      process.env.DB_PATH ??
        fileURLToPath(new URL("../../data/profiles.sqlite", import.meta.url)),
    ),
    logger: true,
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      void app.close().then(() => process.exit(0));
    });
  await app.listen({
    port: Number(process.env.API_PORT ?? 3001),
    host: "127.0.0.1",
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
