---
name: sirubot-components
description: SiruBOT's rules for laying out Discord screens, and the catalog of every Discord component with its limits. Read before adding, moving or choosing a button, select, menu, pager or modal input, or when asked what a Discord component can do.
---

# SiruBOT Components

Two parts: the **layout rules** every screen follows, and the **catalog** of what Discord offers. How to write the view code (custom IDs, handlers, sessions, Korean copy) is in the `component-view` skill.

## Layout rules

### 1. Pick the kind of screen first

| Kind | Examples | Rows, top to bottom |
|---|---|---|
| **List** | chart, queue, library, TTS dictionary | text with the items, `listRow`, select for one shown item, one row for moving elsewhere |
| **Form** | settings, filters, TTS panel, security | text with current values, selects, one button row (main action first, back last) |
| **Launcher** | the player's 더 보기 | up to three buttons per row, short labels together so a phone row fills evenly |
| **Confirm** | delete, turn off | what will be lost, then the danger button and a button that keeps things as they are |

### 2. One button row does the work

```
List    [←] [2/10] [→] [Primary action] [⋯]
Form    [Main action] [Second action] [Back] [⋯]
```

- Build a list row with `listRow` (`lib/listRow.ts`). `listRow.test.ts` fails on a hand-made pager.
- The number between the arrows opens `pageModal`, and `parsePage` reads the answer (`lib/pageJump.ts`). The chart card drops the number to fit three play buttons, so it shows the page in its `-#` line through `pageText`.
- One Primary button per screen: the thing most people came to do.

### 3. Dangerous and rare actions go in `⋯`

- Build the menu with `overflowMenu` (`lib/overflowMenu.ts`). Put anything that deletes, clears, cancels or turns off in the last group with `danger: true`, away from everyday actions.
- Ask again with a Confirm screen (`confirmInFollowUp`) before doing something that cannot be undone. A red button on a Confirm screen is right; on any other screen it belongs in `⋯`.
- Keep a red button visible only where the danger is the purpose of the screen: closing a ticket, kicking or banning from an alert, the privacy screen.
- A press arrives as a `MenuActionItemInteraction`. Register the handler as `InteractionHandlerTypes.MessageComponent`, and read select values with `'values' in interaction` rather than `!interaction.isButton()`.

### 4. Keep it short

- Four control rows and three selects at most. Move the rest to a second screen, `⋯` or a modal.
- A select that shows a default value hides its placeholder, so its options name the setting: `곡 전환: 자동 믹스`, `EQ: 베이스`, `한국어 목소리`.
- Put the heading and the items in the same Section as a cover. A short heading alone beside an image leaves an empty gap. Use a second Text Display in that Section to separate them.
- Beside a cover, one item stays on one line: title and artist within 44 columns (`textWidth`).

### 5. Look at it

Post the view with real data to the test channel and look at it at two widths: a full window, and a window narrowed until the message is about 300 pixels wide, which is how a phone wraps it. Done means no lone button on its own line, no empty gap, and no cut-off label at either width.

## Catalog

Checked against the Discord docs on 2027-01-02, with discord.js 14.29. Fields, limits and code for each: [`references/components.md`](references/components.md).

**In messages**

| Type | Component | Use it for | Builder |
|---|---|---|---|
| 17 | Container | the box around a screen | `createContainer()` from `@sirubot/utils` |
| 10 | Text Display | all text | `TextDisplayBuilder` |
| 9 | Section | text with one cover, button or `⋯` at its right | `SectionBuilder` |
| 11 | Thumbnail | a cover in a Section, five sizes | `ThumbnailBuilder` |
| 12 | Media Gallery | 1 to 10 pictures or videos | `MediaGalleryBuilder` |
| 13 | File | one attached file | `FileBuilder` |
| 14 | Separator | a line or a gap | `addSeparator()` from `@sirubot/utils` |
| 24 | **Collapsible** (Dec 2026) | long help or details the reader can fold | `CollapsibleBuilder` |
| 1 | Action Row | five buttons and `⋯` menus, or one select | `ActionRowBuilder` |
| 2 | Button | the actions people came for | `ButtonBuilder` |
| 25, 26 | **Overflow Menu** and its items (Dec 2026) | rare and dangerous actions | `overflowMenu()` |
| 3 | String Select | choosing from up to 25 options | `StringSelectMenuBuilder` |
| 5, 6, 7, 8 | User, Role, Mentionable, Channel Select | choosing from the server | `UserSelectMenuBuilder` and so on |

**In modals** (each inside a Label, type 18, except Text Display)

| Type | Component | Use it for |
|---|---|---|
| 4 | Text Input | typed text |
| 3, 5 to 8 | Selects | the same choices as in messages |
| 19 | File Upload | up to 10 files, limited by kind |
| 21 | Radio Group | one of 2 to 10 |
| 22 | Checkbox Group | several of 1 to 10 |
| 23 | Checkbox | one yes or no |
| 28 | **Color Picker** (Dec 2026) | a color, instead of typing `#FF85C0` |
| 10 | Text Display | a short explanation |

## Limits that break a message

- A message with `MessageFlags.IsComponentsV2` carries no `content`, `embeds`, `poll` or `stickers`, and the flag cannot be taken off later. Editing an older message to V2 needs those fields set to `null`.
- 40 components in total. Children count, so do the children of a Collapsible and each item of an Overflow Menu.
- 4000 characters across all Text Displays, folded ones included.
- `custom_id` is 1 to 100 characters and unique in the message.
- An attached file shows only when a Thumbnail, Media Gallery or File points at `attachment://<name>`.
- Mentions in a Text Display ping people. Send `allowedMentions: { parse: [] }` unless a ping is wanted.
