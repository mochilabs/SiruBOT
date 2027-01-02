# Components V2 — Reference

Each display component with its builder, key methods, and caveats.

## Text Display

Markdown-formatted text that replaces the `content` field. Mentions notify users/roles — control via `allowedMentions`.

```js
const { TextDisplayBuilder } = require('discord.js');

const text = new TextDisplayBuilder()
  .setContent('**Bold**, *italic*, `code`, and :emoji: all work.');
```

- Can be used inside **modals** (see modal guide).
- Total text across all Text Displays ≤ 4000 chars.

## Section

1–3 Text Display components plus **one** accessory: a Thumbnail, a Button or an Overflow Menu (`setOverflowMenuAccessory`).

```js
const { SectionBuilder, ThumbnailBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

// Thumbnail accessory
const withThumb = new SectionBuilder()
  .addTextDisplayComponents(
    (t) => t.setContent('**Title**'),
    (t) => t.setContent('A description line.'),
  )
  .setThumbnailAccessory(
    (thumb) => thumb.setDescription('alt text').setURL('https://example.com/avatar.png'),
  );

// Button accessory
const withButton = new SectionBuilder()
  .addTextDisplayComponents((t) => t.setContent('**Docs**'))
  .setButtonAccessory(
    (b) => b.setCustomId('open_docs').setLabel('Open').setStyle(ButtonStyle.Primary),
  );
```

- `addTextDisplayComponents(...)` accepts builder instances or callbacks.
- No accessory wanted → use a plain `TextDisplay` instead.

## Thumbnail

Image accessory inside a Section. Supports **alt text** (`setDescription`) and **spoiler** (`setSpoiler(true)`).

```js
const { ThumbnailBuilder, AttachmentBuilder } = require('discord.js');

const file = new AttachmentBuilder('./avatar.png').setName('avatar.png');

const thumb = new ThumbnailBuilder({ media: { url: 'attachment://avatar.png' } })
  .setDescription('User avatar');
```

- URL can be `attachment://<name>` or any external URL.
- `setSize(ThumbnailSize)` (December 2026): `0` Large Responsive (default), `1` Large, `2` Medium Responsive, `3` Medium, `4` Small.
- If you use an attachment, include it in `files: [...]` and reference it here.

## Media Gallery

Grid of up to **10** media items. Each item supports `setDescription` (alt text) and `setSpoiler(true)`.

```js
const { MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');

const gallery = new MediaGalleryBuilder().addItems(
  new MediaGalleryItemBuilder()
    .setDescription('First image')
    .setURL('attachment://a.png'),
  new MediaGalleryItemBuilder()
    .setDescription('Blurred image')
    .setURL('https://i.imgur.com/AfFp7pu.png')
    .setSpoiler(true),
);
```

## File

Displays a single uploaded file in the message body. **No** alt text (unlike Thumbnail/Gallery), but supports `setSpoiler(true)`.

```js
const { FileBuilder, AttachmentBuilder } = require('discord.js');

const file = new AttachmentBuilder('./data.json').setName('data.json');
const fileComponent = new FileBuilder().setURL('attachment://data.json');

// send with: files: [file]
```

- Multiple File components → multiple files in one message.
- The referenced attachment must be in `files`.

## Separator

Vertical padding plus optional divider. Two spacing sizes and a divider toggle (default `true`).

```js
const { SeparatorBuilder, SeparatorSpacingSize } = require('discord.js');

const gap = new SeparatorBuilder()
  .setDivider(false)          // no line drawn
  .setSpacing(SeparatorSpacingSize.Large);
```

- `SeparatorSpacingSize.Small` | `.Large`.
- A message containing *only* Separators shows no visible content.

## Container

Groups child components inside a rounded box, optional accent color (left bar) and spoiler (blurs all content).

```js
const { ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, UserSelectMenuBuilder } = require('discord.js');

const box = new ContainerBuilder()
  .setAccentColor(0x0099ff)
  .setSpoiler(true)
  .addTextDisplayComponents((t) => t.setContent('Inside a container'))
  .addActionRowComponents((row) =>
    row.setComponents(new UserSelectMenuBuilder().setCustomId('pick').setPlaceholder('Select users')),
  )
  .addSeparatorComponents((s) => s);
```

- Child-adding methods: `addTextDisplayComponents`, `addSectionComponents`, `addSeparatorComponents`, `addMediaGalleryComponents`, `addFileComponents`, `addActionRowComponents`, `addCollapsibleComponents`.
- No accent color → left bar matches background (unlike embeds).

## Button

Link or interaction control; usable as a Section accessory or inside an Action Row.

```js
const { ButtonBuilder, ButtonStyle } = require('discord.js');

const link = new ButtonBuilder()
  .setLabel('Docs')
  .setURL('https://discord.com/developers/docs/components/overview')
  .setStyle(ButtonStyle.Link);

const action = new ButtonBuilder()
  .setCustomId('do_thing')
  .setLabel('Do Thing')
  .setStyle(ButtonStyle.Primary);
```

- Link buttons use `.setURL()`; interaction buttons use `.setCustomId()` + `.setStyle()`.

## Select Menus

Interactive dropdowns. Variants: `ChannelSelectMenuBuilder`, `UserSelectMenuBuilder`, `RoleSelectMenuBuilder`, `StringSelectMenuBuilder`, `MentionableSelectMenuBuilder`.

```js
const { ChannelSelectMenuBuilder, ActionRowBuilder } = require('discord.js');

const menu = new ChannelSelectMenuBuilder()
  .setCustomId('channel_select')
  .setPlaceholder('Select a channel…');

const row = new ActionRowBuilder().addComponents(menu);
```

- Select menus belong in an `ActionRow` (or a Container's `addActionRowComponents`).

## Collapsible (type 24, December 2026)

Fold-out items. Each reader opens and closes them on their own client: the app gets no interaction and cannot read the state, so anything that must react to opening belongs behind a button.

```js
const { CollapsibleBuilder, CollapsibleItemBuilder } = require('discord.js');

const more = new CollapsibleBuilder().addItems(
  new CollapsibleItemBuilder()
    .setLabel('Details')              // 1–100 characters, plain text, cut to one line
    .setDescription('Optional')       // 1–100 characters, plain text, cut to two lines
    .setExpanded(false)               // state when the message is first shown
    .addTextDisplayComponents((t) => t.setContent('Hidden until opened')),
);

container.addCollapsibleComponents(more);
```

- 1–10 items, each with at least one child: Action Row, Section, Text Display, Media Gallery, File or Separator.
- Messages only, at the top level or in a Container. Collapsibles do not nest.
- The Collapsible and the children inside its items count toward the 40 components; the items themselves do not. Hidden text still counts toward 4000 characters.

## Overflow Menu (type 25) and Menu Action Item (type 26), December 2026

A `⋯` button that opens a list of actions. Build it with `overflowMenu` (`apps/bot/src/lib/overflowMenu.ts`). Sits in an Action Row beside buttons, or as a Section accessory.

- 1–8 groups (`setLabel` optional, 80 characters), 8 items at most across all groups.
- Item: `setLabel` (80), `setDescription` (100), `setEmoji`, `setDisabled`, `setStyle(MenuActionItemStyle)`: Default, Danger or Link. Link items take `setURL` and send no interaction; the others need `setCustomId`.
- A press arrives as a component interaction of type 26: check `interaction.isMenuActionItem()`. In Sapphire, register the handler as `InteractionHandlerTypes.MessageComponent`; `Button` handlers never see it.
- The menu and every item count toward the 40 components. An Action Row holds 5 buttons and overflow menus combined.

## Modal inputs

Each input goes inside its own `LabelBuilder` (`setLabel` 45 characters, `setDescription` 100). An Action Row around a Text Input is deprecated. Disabled inputs are an error in modals.

| Type | Input | Limits | Submitted value |
|---|---|---|---|
| 4 | Text Input | 4000 characters | `value` |
| 3, 5–8 | String, User, Role, Mentionable, Channel Select | 25 options | `values` |
| 19 | File Upload | 0–10 files; `setFileTypes('image', '.pdf')`, 10 types at most | `values` (attachment IDs) |
| 21 | Radio Group | 2–10 options | `value`, `null` if none |
| 22 | Checkbox Group | 1–10 options | `values` |
| 23 | Checkbox | cannot be required; use a one-option Checkbox Group for that | `value` (boolean) |
| 28 | Color Picker (December 2026) | `setDefaultColor(0–0xFFFFFF)`, no transparency | `value` (integer), `null` if none |

Full field tables: <https://docs.discord.com/developers/components/reference>. New components are announced at <https://docs.discord.com/developers/change-log>.
