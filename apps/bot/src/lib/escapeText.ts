import { escapeMarkdown } from 'discord.js';

/** For names someone else chose: `escapeMarkdown` alone still lets `[text](url)` and `<@id>` through. */
export const escapeText = (text: string): string => escapeMarkdown(text, { maskedLink: true }).replaceAll('<', '\\<');
