# Prototype Instructions

## Explicit user decisions

- User authorized stabilizing genre preferences after a first dislike. The ranker now uses a stronger explicit-genre prior, weaker negative profile contributions, and lower/feedback-decaying exploration. Preserve cached embeddings, BPR optimization and PCA consistency; document the policy in docs/RANKING_FIX.md.

- Loading should use a restrained gold/violet firefly swarm, without the card-outline placeholder or large loading copy. Warm and decode the exact responsive cover resource before applying a recommendation so incoming cards already contain artwork; respect reduced motion and do not let image failures block the flow.

- Show all catalog genres immediately as a scrollable selection list; remove the “Все жанры” / collapse toggle. Keep the list region and dialog geometry stable when selections change.

- Controls must keep their geometry across selection/loading states. Reserve genre checkmark space, keep selected typography/padding unchanged, use a stable scrollable genre region, consistent desktop dialog widths and stable action sizing. Verify desktop and mobile layouts with measured browser bounds.

- Taste map hover/selection should brighten the game marker itself; do not draw a large circular outline around it. Preserve skipped-game crosses and saved-game colours.

- Taste map polish should be restrained and frontend-only: reduce numbered-marker clutter for expanded results, keep all games selectable, clarify the profile marker, and align the sidebar typography/surfaces without changing PCA or ranking.

- Results offer “Показать ещё игры”: append five newly ranked unseen games without another quiz, retain earlier results/saves, persist the expanded list, and deduplicate retries. Leave enough space below all physical saved-card layers for the personal deck label.

- Avatar picker should follow the supplied Yandex-style reference with a round preview and pastel background choices. For the MVP keep just four character options: astronaut, rover, alien and robot; no large emoji catalog. Preserve name/avatar/background on Save and discard all draft edits on Cancel.

- Remove the header project-name/subtitle block and the persistent mouse-drag instruction from the interface; retain profile access and the first-visit gesture tutorial.

- First-time discovery should offer a brief, unobtrusive grey pointing-hand gesture hint for left/right swipes. It must not block cards, should disappear on interaction, support reduced motion, persist dismissal, and offer direct access to the collection.
- During the gesture hint, dim the whole interface beneath the hand and guidance. Keep the guidance in a viewport overlay above all page layers, with clear direction labels and reachable dismissal/collection actions.
- In live discovery, the new-deck label and physical stack count represent remaining quiz answers (question limit minus quiz answers), including the current card, rather than remaining games in the dataset.

- User approved adopting the Claude revision in the existing repository. Keep the root workspace as the working copy; remove the nested import folder after verification. The revision adds a taste map and uses relevance-only ranking for the final results while preserving exploration during the quiz.

- Use Next.js App Router + TypeScript, not Vite (explicit user correction). This overrides the bundled starter runtime/build choice. Sites publication is not requested.
- Desktop is the primary interaction target. Support mouse, keyboard and drag; adapt to mobile without compromising desktop.
- Visual target: magical Yandex Games arena from `exec-bc6a4508-7299-4ed6-8114-c6d02e381acc.png`, not the Music-inspired layout. Keep purple/gold magic, a central card and a compact face-up personal deck.
- Stage 1 is a demonstrable frontend with explicit test data. Ask user to review before proceeding to backend integration.
- Local Playwright/Chromium browser verification is explicitly authorized by the user.
- Refine interactions with light following the card frame, actual card flights from the new deck into the personal deck, and visibly diminishing physical deck layers. Include official Yandex and Games logos with their own links; preserve their colors/proportions.
- Match the user's UI-chrome reference: compact red Yandex symbol and yellow Games controller together at the TOP OF THE LEFT SIDEBAR. No white wordmark badges in the main header and no invented project emblem there. Main header has the hackathon subtitle and project name. Use consistent Gravity icons, quiet navigation, filled sparkle active state and a bottom settings icon.
- Dialogs should feel like polished Yandex service UI: neutral charcoal surfaces, clear titles, readable text, restrained yellow primary actions, consistent close controls and spacing. Keep magic in the card scene. Right swipes must visibly land on the right saved deck, using its measured position and size, with count/layers updated on arrival.
- Personal deck layers represent individual saved games, ordered oldest at the bottom and newest on top. Each layer retains its own game ID, cover and title when another card arrives; never repaint all layers with the newest game's artwork.
- Motion should be restrained and tied to interaction: subtle pointer tilt, frame light responding to drag, a short landing sparkle and a gentle deck settle. Keep background activity quiet, pause canvas work in hidden tabs and respect reduced-motion settings. Avoid persistent confetti or extra interface decoration.
- Left dismissal should continue the mouse throw without snapping back: arc left with a slight turn, gradually soften and dissolve, leaving a short violet sparkle trail. Keep the saved deck unchanged and reduced-motion dismissal a simple fade.
- Typography and profile UI should match the quality and restraint of Yandex services: local Inter (Gravity's documented typeface), clear 400/550/700 hierarchy, readable Cyrillic, consistent Gravity icons and round Gravity avatars. The local name/avatar picker must persist, allow cancel, and avoid suggesting a real Yandex account sign-in.
- User authorized ML integration on 2026-12-13. Use `recommended.py` from `ml_recommender` commit `e32ba50` (Last version) and its supplied `yandex_game_embeddings.npz`; never silently retrain/download embeddings. Explicit TF-IDF mode is diagnostic only. Integration follows the four hackathon criteria, including held-out evaluation without label leakage. Keep fixture UI review available explicitly at `?demo=1`.
- ML branch `d2df2d6` adds 128px game icons. Use actual images, version their URLs, and preserve native resolution with a clear foreground icon and soft backdrop. Live discovery is a bounded 10- or 20-answer quiz (10 by default), followed by five recommendations, rather than asking users to swipe the full catalog. Save/launch/explanation work on the results; refinement adds another ten quiz answers. Results saves must not increment the quiz counter.

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/app` and `src/components` using Next.js App Router. The user explicitly requested removing the Vite config and unnecessary starter artifacts after choosing Next.js. The Vite/Sites starter entry points, worker, scripts and metadata have been removed. Use `npm run dev`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. Do not reintroduce a second frontend runtime.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
