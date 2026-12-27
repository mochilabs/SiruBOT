import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { gatedModuleForNamespace } from '@sirubot/utils/modules';
import { registeredCustomIdNamespaces } from './customId.ts';
import '../features/music/discord/customIds.ts';
import '../features/music/discord/utils/queueViewId.ts';
import '../discord/customIds.ts';
import './confirmationId.ts';
import './screenIds.ts';
import '../features/tickets/discord/customIds.ts';
import '../features/role-panels/discord/customIds.ts';
import '../features/games/discord/customIds.ts';
import '../features/ai-chat/discord/customIds.ts';
import '../features/tts/discord/customIds.ts';
import '../features/emoji-maker/discord/customIds.ts';
import '../features/giveaway/discord/customIds.ts';
import '../features/scheduled-messages/discord/customIds.ts';
import '../features/user-data/discord/customIds.ts';
import '../features/security/discord/customIds.ts';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(full);
		return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [full] : [];
	});
}

describe('customId namespaces', () => {
	it('every declared namespace is unique', () => {
		const namespaces = registeredCustomIdNamespaces();
		expect(new Set(namespaces).size).toBe(namespaces.length);
	});

	it('no defineCustomId call site is missing from the registry', () => {
		const declared = sourceFiles(SRC_ROOT)
			.filter((file) => !file.endsWith(path.join('lib', 'customId.ts')))
			.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/defineCustomId\(\{\s*namespace:\s*'([^']+)'/g)].map((match) => match[1]!));
		expect(declared.toSorted()).toEqual(registeredCustomIdNamespaces().toSorted());
		expect(new Set(declared).size).toBe(declared.length);
	});

	it('no file builds or splits a component id by hand', () => {
		const handMade =
			/setCustomId\(\s*`|\.customId\s*\.\s*(?:startsWith|replace|split|slice)\(|\b\w*(?:_ID|[mM]odalId)\s*=\s*(?:`|'[a-z]+(?:-[a-z]+)+')/;
		const offenders = sourceFiles(SRC_ROOT)
			.filter((file) => file.includes(`${path.sep}discord${path.sep}`))
			.filter((file) => handMade.test(readFileSync(file, 'utf8')));
		expect(offenders.map((file) => path.relative(SRC_ROOT, file))).toEqual([]);
	});

	it.each([
		['role-panel-manage', 'community'],
		['ticket-form', 'community'],
		['giveaway-manage', 'community'],
		['announce-list', 'community'],
		['profile', 'community'],
		['checkin', 'community'],
		['tts-dictionary', 'ai'],
		['tts-voice', 'ai'],
		['weather', 'utility'],
		['delivery', 'utility'],
		['avatar', 'utility'],
		['fortune', 'fun'],
		['developer', 'admin'],
		['ai-memory', null]
	])('%s panels follow the module of their command', (namespace, moduleId) => {
		expect(registeredCustomIdNamespaces()).toContain(namespace);
		expect(gatedModuleForNamespace(namespace)).toBe(moduleId);
	});
});
