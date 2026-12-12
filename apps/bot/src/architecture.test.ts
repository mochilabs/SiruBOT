import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_CYCLES: string[] = [];

const ALLOWED_SERVICES_TO_DISCORD: string[] = [];

const ALLOWED_LIB_TO_DISCORD: string[] = [];

const ALLOWED_DISCORD_TO_CORE: string[] = [];

const APPLICATION_LAYER_DEBT: Record<string, string> = {};

const PROCESS_ENV_ALLOWED: Record<string, string> = {
	'lib/config.ts': 'loadConfig(env) is pure; getConfig() is the single place that hands it process.env'
};

const ENV_UTILITIES_ALLOWED: Record<string, string> = {
	'core/environment.ts': 'setup() loads .env into the process environment; it must run before the first getConfig()'
};

const SERVICES_CONTAINER_ALLOWED: Record<string, string> = {};

const LAVALINK_CONTAINER_ALLOWED: Record<string, string> = {};

const ALLOWED_APPLICATION_TO_DISCORD: string[] = [];

const ALLOWED_FEATURE_TO_DISCORD: string[] = [
	'features/tts/discord/commands/tts.ts -> discord/utils/channels.ts',
	'features/tts/discord/commands/tts.ts -> discord/views/settingResult.ts'
];

const ALLOWED_APPLICATION_TO_GUILD_SETTINGS: string[] = [
	'features/ai-chat/application/aiChat/config.ts -> services/guildSettings/chatPolicy.ts',
	'features/ai-chat/application/aiChat/prompt.ts -> services/guildSettings/playback.ts',
	'features/ai-chat/application/aiTools/botSettings.ts -> services/guildSettings/channels.ts',
	'features/ai-chat/application/aiTools/botSettings.ts -> services/guildSettings/chatPolicy.ts',
	'features/ai-chat/application/aiTools/botSettings.ts -> services/guildSettings/jtc.ts',
	'features/ai-chat/application/aiTools/botSettings.ts -> services/guildSettings/playback.ts',
	'features/ai-chat/application/aiTools/music.ts -> services/guildSettings/playback.ts',
	'features/ai-chat/application/aiTools/musicSettings.ts -> services/guildSettings/mixer.ts',
	'features/ai-chat/application/aiTools/musicSettings.ts -> services/guildSettings/playback.ts',
	'features/music/application/mixerService.ts -> services/guildSettings/mixer.ts',
	'features/music/application/playlistPlayback.ts -> services/guildSettings/channels.ts',
	'features/music/application/sponsorBlockService.ts -> services/guildSettings/mixer.ts',
	'features/tts/application/chatTts.ts -> services/guildSettings/chatPolicy.ts',
	'features/tts/application/chatTts.ts -> services/guildSettings/playback.ts'
];

function listSourceFiles(dir: string): string[] {
	const result: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) result.push(...listSourceFiles(full));
		else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.d.ts')) result.push(full);
	}
	return result;
}

const toRel = (file: string) => path.relative(SRC_ROOT, file).split(path.sep).join('/');

interface ImportedSpecifier {
	specifier: string;
	typeOnly: boolean;
}

/** AST-based so namespace imports, dynamic `import()` and `require()` cannot slip past the ratchet. */
function parseImportSpecifiers(fileName: string, sourceText: string): ImportedSpecifier[] {
	const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
	const found: ImportedSpecifier[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
			const specifier = node.moduleSpecifier;
			if (specifier && ts.isStringLiteralLike(specifier)) {
				found.push({
					specifier: specifier.text,
					typeOnly: ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly === true : node.isTypeOnly
				});
			}
		} else if (ts.isCallExpression(node)) {
			const arg = node.arguments[0];
			const dynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
			const requireCall = ts.isIdentifier(node.expression) && node.expression.text === 'require';
			if ((dynamicImport || requireCall) && arg && ts.isStringLiteralLike(arg)) {
				found.push({ specifier: arg.text, typeOnly: false });
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return found;
}

function importSpecifiers(file: string): ImportedSpecifier[] {
	return parseImportSpecifiers(file, readFileSync(file, 'utf8'));
}

function collectSpecifiers(): Map<string, string[]> {
	const specifiers = new Map<string, string[]>();
	for (const file of listSourceFiles(SRC_ROOT)) {
		specifiers.set(
			toRel(file),
			importSpecifiers(file)
				.filter((entry) => !entry.typeOnly)
				.map((entry) => entry.specifier)
		);
	}
	return specifiers;
}

function applicationImportViolation(file: string, specifier: string): string | null {
	if (specifier === '@sapphire/framework' || specifier.startsWith('@sapphire/')) return 'imports @sapphire/*';
	if (!specifier.startsWith('.')) return null;
	const target = toRel(path.resolve(path.dirname(path.join(SRC_ROOT, file)), specifier));
	if (/(^|\/)views?\//.test(target)) return 'imports a view file';
	if (/^(discord|features\/[^/]+\/discord)\/(interaction-handlers|commands|subcommands|listeners)\//.test(target))
		return 'imports a Sapphire piece';
	return null;
}

function buildGraph(): Map<string, Set<string>> {
	const files = listSourceFiles(SRC_ROOT);
	const known = new Set(files.map(toRel));
	const graph = new Map<string, Set<string>>();
	for (const file of files) {
		const from = toRel(file);
		const targets = new Set<string>();
		for (const entry of importSpecifiers(file)) {
			if (entry.typeOnly || !entry.specifier.startsWith('.')) continue;
			const to = toRel(path.resolve(path.dirname(file), entry.specifier));
			if (known.has(to)) targets.add(to);
		}
		graph.set(from, targets);
	}
	return graph;
}

function findCycles(graph: Map<string, Set<string>>): string[] {
	let counter = 0;
	const index = new Map<string, number>();
	const low = new Map<string, number>();
	const stack: string[] = [];
	const onStack = new Set<string>();
	const cycles: string[] = [];
	const visit = (node: string): void => {
		index.set(node, counter);
		low.set(node, counter++);
		stack.push(node);
		onStack.add(node);
		for (const next of graph.get(node) ?? []) {
			if (!index.has(next)) {
				visit(next);
				low.set(node, Math.min(low.get(node)!, low.get(next)!));
			} else if (onStack.has(next)) {
				low.set(node, Math.min(low.get(node)!, index.get(next)!));
			}
		}
		if (low.get(node) === index.get(node)) {
			const component: string[] = [];
			let member: string;
			do {
				member = stack.pop()!;
				onStack.delete(member);
				component.push(member);
			} while (member !== node);
			if (component.length > 1) cycles.push(component.sort().join(' <-> '));
		}
	};
	for (const node of graph.keys()) if (!index.has(node)) visit(node);
	return cycles.sort();
}

function crossFeatureViolations(graph: Map<string, Set<string>>): string[] {
	const violations: string[] = [];
	for (const [from, targets] of graph) {
		const fromFeature = /^features\/([^/]+)\//.exec(from)?.[1];
		if (!fromFeature) continue;
		for (const to of targets) {
			const toFeature = /^features\/([^/]+)\//.exec(to)?.[1];
			if (toFeature && toFeature !== fromFeature && to !== `features/${toFeature}/index.ts`) violations.push(`${from} -> ${to}`);
		}
	}
	return violations.sort();
}

function edgesBetween(graph: Map<string, Set<string>>, fromDir: string, toDir: string): string[] {
	const edges: string[] = [];
	for (const [from, targets] of graph) {
		if (!from.startsWith(`${fromDir}/`)) continue;
		for (const to of targets) if (to.startsWith(`${toDir}/`)) edges.push(`${from} -> ${to}`);
	}
	return edges.sort();
}

function edgesWhere(graph: Map<string, Set<string>>, fromMatches: (file: string) => boolean, toMatches: (file: string) => boolean): string[] {
	const edges: string[] = [];
	for (const [from, targets] of graph) {
		if (!fromMatches(from)) continue;
		for (const to of targets) if (toMatches(to)) edges.push(`${from} -> ${to}`);
	}
	return edges.sort();
}

const isFeatureApplication = (file: string) => /^features\/[^/]+\/application\//.test(file);

function expectRatchet(actual: string[], allowed: string[], advice: string): void {
	const allowedSet = new Set(allowed);
	const actualSet = new Set(actual);
	const added = actual.filter((edge) => !allowedSet.has(edge));
	const stale = allowed.filter((edge) => !actualSet.has(edge));
	expect(added, `New forbidden dependency. ${advice}\n  ${added.join('\n  ')}`).toEqual([]);
	expect(stale, `Allowlist entry no longer exists, delete it from the allowlist in architecture.test.ts:\n  ${stale.join('\n  ')}`).toEqual([]);
}

describe('bot architecture guard rails', () => {
	const graph = buildGraph();

	it('has no runtime import cycles beyond the allowlist', () => {
		expectRatchet(findCycles(graph), ALLOWED_CYCLES, 'Break the cycle by moving the shared code into a third file that both sides import.');
	});

	it('services/ does not import from src/discord/ beyond the allowlist', () => {
		expectRatchet(
			edgesBetween(graph, 'services', 'discord'),
			ALLOWED_SERVICES_TO_DISCORD,
			'Move the needed code into services/ or lib/, or have the Discord piece call the service instead (src/discord depends on services, not the reverse).'
		);
	});

	it('services/ does not import container beyond the allowlist', () => {
		const importsContainer = (file: string) =>
			/^\s*import\s+(?!type\b)\{[^}]*\bcontainer\b[^}]*\}\s+from\s+['"]@sapphire\/(framework|pieces)['"]/m.test(
				readFileSync(path.join(SRC_ROOT, file), 'utf8')
			);
		const actual = listSourceFiles(SRC_ROOT)
			.map(toRel)
			.filter((file) => file.startsWith('services/') && importsContainer(file))
			.sort();
		expectRatchet(
			actual,
			Object.keys(SERVICES_CONTAINER_ALLOWED).sort(),
			'Services take their dependencies through deps; BotApplication.setupServices is the only place that reads container.'
		);
	});

	it('features/music/lavalink/ does not import container beyond the allowlist', () => {
		const importsContainer = (file: string) =>
			/^\s*import\s+(?!type\b)\{[^}]*\bcontainer\b[^}]*\}\s+from\s+['"]@sapphire\/(framework|pieces)['"]/m.test(
				readFileSync(path.join(SRC_ROOT, file), 'utf8')
			);
		const actual = listSourceFiles(SRC_ROOT)
			.map(toRel)
			.filter((file) => file.startsWith('features/music/lavalink/') && importsContainer(file))
			.sort();
		expectRatchet(
			actual,
			Object.keys(LAVALINK_CONTAINER_ALLOWED).sort(),
			'Lavalink modules take their dependencies through LavalinkDeps (features/music/lavalink/deps.ts); BotApplication.setupServices builds them.'
		);
	});

	it('lib/ does not import from src/discord/ beyond the allowlist', () => {
		expectRatchet(
			edgesBetween(graph, 'lib', 'discord'),
			ALLOWED_LIB_TO_DISCORD,
			'Move the needed code into lib/, or have the Discord piece import lib instead (src/discord depends on lib, not the reverse).'
		);
	});

	it('src/discord/ does not import from core/ beyond the allowlist', () => {
		expectRatchet(
			edgesBetween(graph, 'discord', 'core'),
			ALLOWED_DISCORD_TO_CORE,
			'Move the shared code (for example the logger) out of core/ into lib/, or receive it via the container; core/ wires src/discord, so src/discord must not depend on it.'
		);
	});

	it('features/*/application/ stays free of Sapphire, views and pieces', () => {
		const violations: string[] = [];
		for (const [file, list] of collectSpecifiers()) {
			if (!/^features\/[^/]+\/application\//.test(file)) continue;
			for (const specifier of list) {
				if (applicationImportViolation(file, specifier)) violations.push(`${file} -> ${specifier}`);
			}
		}
		expectRatchet(
			violations.sort(),
			Object.keys(APPLICATION_LAYER_DEBT).sort(),
			'The application layer must not depend on frameworks, views or Sapphire pieces; pass what it needs through deps instead.'
		);
	});

	it('features/*/application/ does not import src/discord/', () => {
		expectRatchet(
			edgesWhere(graph, isFeatureApplication, (to) => to.startsWith('discord/')),
			ALLOWED_APPLICATION_TO_DISCORD,
			'The application layer must not import the Discord shell (src/discord/). Take a port through deps, and let the piece or responder adapt.'
		);
	});

	it('features/ files import src/discord/ only for the allowlisted edges', () => {
		expectRatchet(
			edgesWhere(
				graph,
				(file) => file.startsWith('features/'),
				(to) => to.startsWith('discord/')
			),
			ALLOWED_FEATURE_TO_DISCORD,
			'Move the shared helper out of src/discord/ into lib/ (or into the feature) instead of importing the bot-wide shell from features/.'
		);
	});

	it('features/*/application/ imports services/guildSettings/ only for the allowlisted edges', () => {
		expectRatchet(
			edgesWhere(graph, isFeatureApplication, (to) => to.startsWith('services/guildSettings/')),
			ALLOWED_APPLICATION_TO_GUILD_SETTINGS,
			'Pass the settings value through deps (or a narrow port) instead of importing the settings store from an application layer.'
		);
	});

	it('features/<a>/ imports features/<b>/ only through its index.ts', () => {
		const violations = crossFeatureViolations(graph);
		expect(
			violations,
			`Import the other feature through features/<name>/index.ts, and export what you need from there:\n  ${violations.join('\n  ')}`
		).toEqual([]);
	});

	it('the cross-feature rule catches deep imports', () => {
		const fake = new Map([
			['features/a/discord/x.ts', new Set(['features/b/application/y.ts'])],
			['features/c/discord/x.ts', new Set(['features/d/index.ts', 'features/c/application/z.ts'])]
		]);
		expect(crossFeatureViolations(fake)).toEqual(['features/a/discord/x.ts -> features/b/application/y.ts']);
	});

	it('the import scanner sees namespace, dynamic, require and type-only imports', () => {
		const source = [
			"import { a } from './a.ts';",
			"import type { B } from './b.ts';",
			"import * as framework from '@sapphire/framework';",
			"const lazy = () => import('./lazy.ts');",
			"const required = require('./required.cjs');"
		].join('\n');
		expect(parseImportSpecifiers('fixture.ts', source)).toEqual([
			{ specifier: './a.ts', typeOnly: false },
			{ specifier: './b.ts', typeOnly: true },
			{ specifier: '@sapphire/framework', typeOnly: false },
			{ specifier: './lazy.ts', typeOnly: false },
			{ specifier: './required.cjs', typeOnly: false }
		]);
	});

	it('the application-layer rule catches forbidden imports', () => {
		const file = 'features/music/application/control.ts';
		expect(applicationImportViolation(file, '@sapphire/framework')).not.toBeNull();
		expect(applicationImportViolation(file, '@sapphire/pieces')).not.toBeNull();
		expect(applicationImportViolation(file, '../discord/views/volume.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../discord/subcommands/volume.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../discord/interaction-handlers/controllerButton.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../../../features/embed-fix/discord/listeners/embedFix.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../discord/views/ticket.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../discord/interaction-handlers/ticketButton.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../discord/commands/ticket.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../../../discord/commands/ping.ts')).not.toBeNull();
		expect(applicationImportViolation(file, '../../../lib/appError.ts')).toBeNull();
		expect(applicationImportViolation(file, 'discord.js')).toBeNull();
	});

	it('process.env is only touched by the allowed files', () => {
		const offenders = listSourceFiles(SRC_ROOT)
			.filter((file) => /process\.env/.test(readFileSync(file, 'utf8')))
			.map(toRel)
			.filter((file) => !(file in PROCESS_ENV_ALLOWED));
		expect(offenders, `Read configuration through getConfig() (lib/config.ts) instead of process.env:\n  ${offenders.join('\n  ')}`).toEqual([]);
		const stale = Object.keys(PROCESS_ENV_ALLOWED).filter((file) => !/process\.env/.test(readFileSync(path.join(SRC_ROOT, file), 'utf8')));
		expect(stale, `PROCESS_ENV_ALLOWED entry no longer contains process.env, delete it:\n  ${stale.join('\n  ')}`).toEqual([]);
	});

	it('@skyra/env-utilities is only imported by the allowed files', () => {
		const offenders = [...collectSpecifiers()]
			.filter(([file, list]) => list.includes('@skyra/env-utilities') && !(file in ENV_UTILITIES_ALLOWED))
			.map(([file]) => file);
		expect(offenders, `envParse* is gone; read values from getConfig() (lib/config.ts):\n  ${offenders.join('\n  ')}`).toEqual([]);
		const stale = Object.keys(ENV_UTILITIES_ALLOWED).filter((file) => !collectSpecifiers().get(file)?.includes('@skyra/env-utilities'));
		expect(stale, `ENV_UTILITIES_ALLOWED entry no longer imports it, delete it:\n  ${stale.join('\n  ')}`).toEqual([]);
	});

	it('features/*/application/ never calls getConfig() — values arrive through deps', () => {
		const offenders = listSourceFiles(SRC_ROOT)
			.map(toRel)
			.filter((file) => /^features\/[^/]+\/application\//.test(file))
			.filter((file) => /\bimport\s[^;]*\bgetConfig\b|lib\/config\.ts/.test(readFileSync(path.join(SRC_ROOT, file), 'utf8')));
		expect(
			offenders,
			`The application layer must receive config values through its deps, not call getConfig():\n  ${offenders.join('\n  ')}`
		).toEqual([]);
	});
});
