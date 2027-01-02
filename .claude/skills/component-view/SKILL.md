---
name: component-view
description: Create or modify SiruBOT Components V2 views (playback notification, controller, queue, settings, error): screen layout rules, buttons, selects, pagers and Korean copy.
---

# Component Views (Discord Components V2)

Views live as functions in `apps/bot/src/discord/views/`, or in `apps/bot/src/features/<name>/discord/views/` for feature folders. New views use Components V2, not legacy embeds (`EmbedBuilder`).

1. Start with helpers from `@sirubot/utils`: `createContainer()` (auto DEFAULT_COLOR accent), then `addSeparator(container)` and `createThumbnail(url)` — prefer these over `new`. Thumbnail+text combo: follow the `addTextWithThumbnail` pattern from `features/music/discord/views/play.ts` (SectionBuilder + setThumbnailAccessory; TextDisplay alone if no URL).
2. Row order and limits: follow **Screen layout** below. Put buttons/selects inside `container.addActionRowComponents()`. Always send with `flags: [MessageFlags.IsComponentsV2]` — omitting it breaks rendering; check the call site too.
3. customId: never concatenate strings. Declare IDs once with `defineCustomId` (`lib/customId.ts`) in the owning module (`features/music/discord/customIds.ts`, `discord/customIds.ts`, `features/<name>/discord/customIds.ts`, or `lib/` when truly shared). The format is `{namespace}:v{version}:{action}[:{field}...]`; field kinds are `snowflake`, `uint`, `token`, `oneOf` and `nullable`, so values can never contain the `:` delimiter. The view calls `encode`, the handler's `parse()` calls `decode` and returns `this.some(...)` or `this.none()` (`decode` returns `null` for another namespace, another version, or malformed input; there is no legacy-format branch). Namespaces must be unique (`lib/customId.namespaces.test.ts` fails on a missing or duplicate declaration), and the worst-case length must fit 100 characters (checked when the declaration is created). Add a round-trip test that renders the view and feeds its IDs to the handler.
4. State: derive button disabled/emoji/labels from player state (paused, repeatMode, queue length, page bounds). Queue pagination: `QUEUE_PAGE_SIZE` (10, `views/queue.ts`) + the `clampQueuePage` helper (`utils/queueViewId.ts`, the `queue:v1` declaration; queue view state lives in customIds, not on the player). Select option labels are capped at 100 chars — truncate via `formatTrack(..., { titleLength: { maxLength: 80 } })`.
5. Text: Korean; keep existing tone (`-#` subtext, `###` headings, app emoji through `emoji(name)`). Reuse `formatTrack` / `formatTime` / `formatTimeToKorean` / `emojiProgressBar` / `volumeToEmoji` — don't create new formatters. One-line errors: `errorView(message)`.
6. Names on a narrow line: `fitWidth` and `fitName` (`lib/text.ts`) cut at a word end without an ellipsis, counting Korean and Japanese as two columns. `fitWithDots` adds `...` and is only for the original titles of long videos and for chapter names. Start numbered lines with `lineNumber(n)`, because mobile Discord turns `1.` into a widely spaced list.
7. Interactive messages that wait for presses (select/cancel, vote, paged panels): use `createComponentSession` (`lib/componentSession.ts`) instead of a hand-written collector; call `session.settle(reason)` where the flow ends, and show `expiredScreen(...)` (`lib/expiredScreen.ts`) in `onTimeout`. A private screen that can be opened again gets an entry in `REOPENABLE_SCREENS` (`lib/screenIds.ts`), an opener in `discord/interaction-handlers/reopenScreen.ts`, and its namespace in `closedSession.ts` (presses after a bot restart). The public added-song card has its own handler for that, `closedAddedCard.ts`. For a screen others can see, pass `owner.command` so they learn how to open their own.
8. Server settings actions: a new `settingsId` action needs one entry in `SETTINGS_ACTIONS` (`features/music/discord/settings/`, pages in `core.ts`, `audio.ts`, `ai.ts`, `chatTools.ts`): the `control` (screen, row, builder), the screen to redraw (`mode`) and an `apply`. `views/settings.ts` builds the control rows from the table; it only holds each screen's text and row order (`SCREENS`). Typecheck fails if the table lacks an action.

## Screen layout

Every screen is one of two kinds. Settle the kind and its row order before writing code.

**List screens** (items across pages: chart, queue, library, TTS dictionary), top to bottom:

1. One text block: `###` heading, the items, then one `-#` line with totals, plus the page (`pageText`) when the pager has no number button. With a cover, put the heading and the items in the same Section as the Thumbnail. Items may sit below it only when the heading block itself is three lines or more; anything shorter leaves an empty gap beside the image.
2. One button row from `listRow` (`lib/listRow.ts`): the three-button pager `←` `2/10` `→` plus up to two actions, most used first and only that one Primary. The number button opens `pageModal` (`lib/pageJump.ts`) to jump to a page; read the answer with `parsePage`. The chart card alone drops the number (`jumpId`) to fit three play buttons. `listRow.test.ts` fails on a hand-made pager.
3. The select that picks one of the items shown above it.
4. At most one more row: moving elsewhere, managing, and everything destructive (another chart, back to the library, clear the queue).

**Form screens** (settings, setup, filters), top to bottom: text with the current values, selects, then one button row with the main action first and back last.

Both kinds:

- Four control rows and two selects at most. Move the rest to a second screen, an Overflow Menu (`⋯`) or a modal.
- Each select says what it changes through its placeholder, or a bold one-line title above it when it shows a default value.
- The labels of one button row total about 24 Korean characters, so the row stays on one line on a phone.
- Beside a thumbnail, one item stays on one line: title and artist within 44 columns (`textWidth`).
- Before calling it done, post the view with real data to the test channel and look at it.

Deliver: complete view function code + a table of required flags/customIds at each call site (handler/command). Flag Discord limits up front if hit (5 buttons per row, 25 select options, 4000 chars text).