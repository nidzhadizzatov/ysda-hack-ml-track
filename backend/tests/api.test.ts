import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildServer } from "../src/server.ts";

const catalog = {
  catalog_version: "test-v1",
  engine: "test",
  genres: [{ id: "puzzle", title: "Puzzle" }],
  games: ["one", "two", "three"].map((id) => ({
    id,
    title: id,
    genres: ["puzzle"],
  })),
};
function model() {
  return {
    catalog: async () => catalog,
    rank: async (body: any) => ({
      catalog_version: "test-v1",
      ranking: catalog.games
        .filter((game) => !body.seen_ids.includes(game.id))
        .map((game) => ({ game_id: game.id, score: 0.5, reason: "test" })),
    }),
    map: async (body: any) => ({ trail: body.feedback }),
  };
}
const action = (id: string, kind: string, data = {}) => ({
  profile_id: id,
  event_id: randomUUID(),
  kind,
  ...data,
});

for (const limit of [10, 20])
  test(`quiz ends after ${limit} answers and result saves do not count as quiz swipes`, async () => {
    const data = {
      ...catalog,
      games: Array.from({ length: 50 }, (_, i) => ({
        id: String(i),
        title: String(i),
        genres: ["puzzle"],
      })),
    };
    const diversity: boolean[] = [];
    const service = {
      ...model(),
      catalog: async () => data,
      rank: async (body: any) => (
        diversity.push(body.diversity),
        {
          catalog_version: data.catalog_version,
          ranking: data.games
            .filter((game) => !body.seen_ids.includes(game.id))
            .slice(0, 10)
            .map((game) => ({ game_id: game.id, score: 0.5, reason: "test" })),
        }
      ),
    };
    const app = await buildServer({ model: service });
    const post = async (path: string, payload: Record<string, unknown>) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/" + path,
        payload,
      });
      assert.equal(response.statusCode, 200);
      return response.json();
    };
    try {
      let p = await post("session", {});
      p = await post(
        "action",
        action(p.id, "onboard", { genres: [], question_limit: limit }),
      );
      for (let i = 0; i < limit; i++) {
        assert.equal(p.phase, "quiz");
        p = await post(
          "action",
          action(p.id, "feedback", {
            game_id: p.active,
            interested: i % 2 === 0,
          }),
        );
      }
      assert.equal(p.phase, "results");
      // Cards explore with diversity; only the final picks are pure relevance.
      assert.deepEqual(diversity, [...Array(limit).fill(true), false]);
      assert.equal(p.active, null);
      assert.equal(p.finalRecommendations.length, 5);
      assert.equal(
        p.events.filter((event: any) => event.type === "feedback").length,
        limit,
      );
      const ids = p.finalRecommendations.map((item: any) => item.game_id);
      assert.equal(new Set(ids).size, 5);
      assert.deepEqual(
        (await post("session", { profile_id: p.id })).finalRecommendations,
        p.finalRecommendations,
      );
      const favorite = ids[0];
      const more = action(p.id, "more");
      p = await post("action", more);
      assert.equal(p.phase, "results");
      assert.equal(p.questionLimit, limit);
      assert.equal(p.finalRecommendations.length, 10);
      assert.deepEqual(
        p.finalRecommendations.slice(0, 5).map((item: any) => item.game_id),
        ids,
      );
      assert.equal(
        new Set(p.finalRecommendations.map((item: any) => item.game_id)).size,
        10,
      );
      assert.equal(
        p.events.filter((event: any) => event.type === "feedback").length,
        limit,
      );
      p = await post("action", more);
      assert.equal(p.finalRecommendations.length, 10);
      assert.deepEqual(
        (await post("session", { profile_id: p.id })).finalRecommendations,
        p.finalRecommendations,
      );
      p = await post("action", action(p.id, "favorite", { game_id: favorite }));
      assert.equal(p.answers[favorite], true);
      p = await post("action", action(p.id, "favorite", { game_id: favorite }));
      assert.equal(
        p.events.filter((event: any) => event.type === "feedback").length,
        limit + 1,
      );
      p = await post("action", action(p.id, "continue"));
      assert.equal(p.phase, "quiz");
      assert.equal(p.questionLimit, limit + 10);
      assert.ok(!ids.includes(p.active));
    } finally {
      await app.close();
    }
  });

test("profiles isolate feedback, deduplicate retries, serialize actions and survive restart", async () => {
  const directory = mkdtempSync(join(tmpdir(), "next-game-"));
  const dbPath = join(directory, "state.sqlite");
  let app = await buildServer({ model: model(), dbPath });
  const post = (path: string, payload: Record<string, unknown>) =>
    app.inject({ method: "POST", url: "/api/" + path, payload });
  try {
    const first = (await post("session", {})).json();
    const second = (await post("session", {})).json();
    const onboard = await post(
      "action",
      action(first.id, "onboard", { genres: [] }),
    );
    assert.equal(onboard.statusCode, 200);
    assert.equal(onboard.json().active, "one");
    const vote = action(first.id, "feedback", {
      game_id: "one",
      interested: true,
    });
    const [a, b] = await Promise.all([
      post("action", vote),
      post("action", vote),
    ]);
    assert.equal(a.statusCode, 200);
    assert.equal(b.statusCode, 200);
    assert.equal(
      b.json().events.filter((e: any) => e.type === "feedback").length,
      1,
    );
    assert.equal(b.json().active, "two");
    assert.equal(
      (await post("action", { ...vote, interested: false })).statusCode,
      409,
    );
    assert.equal(
      (await post("session", { profile_id: second.id })).json().seen.length,
      0,
    );
    assert.equal(
      (
        await post(
          "action",
          action(first.id, "feedback", { game_id: "one", interested: false }),
        )
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await post(
          "action",
          action(first.id, "genres", { genres: ["unknown"] }),
        )
      ).statusCode,
      400,
    );
    await app.close();
    app = await buildServer({ model: model(), dbPath });
    const restored = (await post("session", { profile_id: first.id })).json();
    assert.equal(restored.answers.one, true);
    assert.equal(restored.active, "two");
    assert.equal(restored.revision, 2);
    const reset = (await post("action", action(first.id, "reset"))).json();
    assert.deepEqual(reset.answers, {});
    assert.equal(reset.onboarded, false);
    assert.equal(reset.revision, 3);
  } finally {
    await app.close();
    assert.ok(directory.startsWith(join(tmpdir(), "next-game-")));
    rmSync(directory, { recursive: true, force: true });
  }
});

test("taste map uses the stored answers and hides unknown profiles", async () => {
  const app = await buildServer({ model: model() });
  const post = (path: string, payload: Record<string, unknown>) =>
    app.inject({ method: "POST", url: "/api/" + path, payload });
  try {
    const p = (await post("session", {})).json();
    await post("action", action(p.id, "onboard", { genres: [] }));
    await post(
      "action",
      action(p.id, "feedback", { game_id: "one", interested: true }),
    );
    const map = await post("map", { profile_id: p.id });
    assert.equal(map.statusCode, 200);
    assert.deepEqual(map.json().trail, [{ game_id: "one", interested: true }]);
    assert.equal(
      (await post("map", { profile_id: randomUUID() })).statusCode,
      404,
    );
  } finally {
    await app.close();
  }
});

test("a failed model call does not lose the active card or commit feedback", async () => {
  const service = model();
  let unavailable = false;
  const app = await buildServer({
    model: {
      ...service,
      rank: async (body) => {
        if (unavailable) throw new Error("offline");
        return service.rank(body);
      },
    },
  });
  try {
    const post = (path: string, payload: Record<string, unknown>) =>
      app.inject({ method: "POST", url: "/api/" + path, payload });
    const p = (await post("session", {})).json();
    await post("action", action(p.id, "onboard", { genres: [] }));
    unavailable = true;
    const vote = action(p.id, "feedback", {
      game_id: "one",
      interested: false,
    });
    assert.equal((await post("action", vote)).statusCode, 503);
    const saved = (await post("session", { profile_id: p.id })).json();
    assert.equal(saved.active, "one");
    assert.deepEqual(saved.answers, {});
    unavailable = false;
    assert.equal((await post("action", vote)).json().answers.one, false);
  } finally {
    await app.close();
  }
});
