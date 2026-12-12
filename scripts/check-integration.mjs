import assert from "node:assert/strict";
const api = process.env.API_URL ?? "http://127.0.0.1:3001/api";
async function call(path, body) {
  const response = await fetch(api + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
const catalog = await call("/catalog");
const first = await call("/session", {}),
  second = await call("/session", {});
assert.notEqual(first.id, second.id);
const send = (kind, data = {}) =>
  call("/action", {
    profile_id: first.id,
    event_id: crypto.randomUUID(),
    kind,
    ...data,
  });
let state = await send("onboard", { genres: [] });
const firstGame = state.active;
assert.ok(firstGame);
assert.ok(
  Math.abs(
    Object.values(state.recommendation.components).reduce((a, b) => a + b, 0) -
      state.recommendation.score,
  ) < 1e-8,
);
const vote = {
  profile_id: first.id,
  event_id: crypto.randomUUID(),
  kind: "feedback",
  game_id: firstGame,
  interested: true,
};
state = await call("/action", vote);
const duplicate = await call("/action", vote);
assert.equal(
  duplicate.events.filter((event) => event.type === "feedback").length,
  1,
);
assert.notEqual(state.active, firstGame);
assert.equal(
  (await call("/session", { profile_id: first.id })).active,
  state.active,
);
assert.equal(
  (await call("/session", { profile_id: second.id })).seen.length,
  0,
);
const rank = async (interested) => {
  const response = await fetch("http://127.0.0.1:8000/rank", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      catalog_version: catalog.catalog_version,
      profile_id: first.id,
      genres: [],
      feedback: [{ game_id: firstGame, interested }],
      seen_ids: [firstGame],
    }),
  });
  assert.equal(response.status, 200);
  return response.json();
};
const like = await rank(true),
  dislike = await rank(false);
assert.notDeepEqual(like.ranking, dislike.ranking);
assert.ok(like.ranking.every((entry) => entry.game_id !== firstGame));
console.log(
  JSON.stringify({
    games: catalog.games.length,
    engine: catalog.engine,
    profilesIsolated: true,
    feedbackIdempotent: true,
    profileRestored: true,
    likeAndDislikeChangeRanking: true,
  }),
);
