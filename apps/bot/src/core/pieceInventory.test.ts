import { describe, expect, it } from 'vitest';
import { collectPieces, discoverPieceRoots } from './pieceScan.testing.ts';
import { PIECE_ROOTS } from './pieceRoots.ts';

const KNOWN_DUPLICATES: string[] = [];

const EXPECTED_PIECES: string[] = [
	'commands:Play This',
	'commands:Read Aloud',
	'commands:View Profile',
	'commands:announce',
	'commands:checkin',
	'commands:delivery',
	'commands:dev',
	'commands:emojimaker',
	'commands:filter',
	'commands:game',
	'commands:giveaway',
	'commands:help',
	'commands:horoscope',
	'commands:lyrics',
	'commands:music',
	'commands:nowplaying',
	'commands:pause',
	'commands:ping',
	'commands:play',
	'commands:playlist',
	'commands:previous',
	'commands:privacy',
	'commands:profile',
	'commands:purge',
	'commands:queue',
	'commands:repeat',
	'commands:say',
	'commands:seek',
	'commands:settings',
	'commands:skip',
	'commands:stop',
	'commands:tts',
	'commands:volume',
	'commands:weather',
	'interaction-handlers:announceManage',
	'interaction-handlers:avatarScreens',
	'interaction-handlers:chapterSelectMenu',
	'interaction-handlers:chatCancel',
	'interaction-handlers:closedSession',
	'interaction-handlers:controllerButton',
	'interaction-handlers:deliveryButton',
	'interaction-handlers:developerMenu',
	'interaction-handlers:emojiMakerForm',
	'interaction-handlers:evalModal',
	'interaction-handlers:filterButton',
	'interaction-handlers:filterSelectMenu',
	'interaction-handlers:fortuneScreens',
	'interaction-handlers:gameForms',
	'interaction-handlers:games',
	'interaction-handlers:giveawayButton',
	'interaction-handlers:giveawayManage',
	'interaction-handlers:helpScreens',
	'interaction-handlers:onboardingButton',
	'interaction-handlers:onboardingSelect',
	'interaction-handlers:panelIdleButton',
	'interaction-handlers:panelIdleSelect',
	'interaction-handlers:playerForms',
	'interaction-handlers:playerMenu',
	'interaction-handlers:profileForms',
	'interaction-handlers:profileScreens',
	'interaction-handlers:queueForms',
	'interaction-handlers:queuePickMenu',
	'interaction-handlers:queueViewButton',
	'interaction-handlers:queueViewSelect',
	'interaction-handlers:reopenScreen',
	'interaction-handlers:rolePanelButton',
	'interaction-handlers:rolePanelManage',
	'interaction-handlers:securityAlert',
	'interaction-handlers:securityMessageForm',
	'interaction-handlers:securitySettings',
	'interaction-handlers:settings',
	'interaction-handlers:settingsModal',
	'interaction-handlers:songSearchButton',
	'interaction-handlers:songSearchForm',
	'interaction-handlers:ticketButton',
	'interaction-handlers:ticketMembers',
	'interaction-handlers:ticketSettings',
	'interaction-handlers:ttsPanelButton',
	'interaction-handlers:ttsPanelSelect',
	'interaction-handlers:verify',
	'interaction-handlers:verifyForm',
	'interaction-handlers:weatherButton',
	'listeners:CoreChatInputCommandError',
	'listeners:CoreContextMenuCommandError',
	'listeners:CoreInteractionCreate',
	'listeners:CoreInteractionHandlerError',
	'listeners:CoreListenerError',
	'listeners:aiHistoryMessageBulkDeleted',
	'listeners:aiHistoryMessageDeleted',
	'listeners:aiHistoryMessageUpdated',
	'listeners:botProfileGuildCreate',
	'listeners:botProfileMemberUpdate',
	'listeners:botProfileReady',
	'listeners:channelDelete',
	'listeners:chatInputCommandDenied',
	'listeners:chatInputCommandSuccess',
	'listeners:chatInputSubcommandError',
	'listeners:chatTts',
	'listeners:clientReady',
	'listeners:commandChannel',
	'listeners:commandRegistrationAudit',
	'listeners:contextMenuCommandDenied',
	'listeners:contextMenuCommandSuccess',
	'listeners:countingChannel',
	'listeners:customCommandPrefix',
	'listeners:customCommandSlash',
	'listeners:embedFix',
	'listeners:emojiEnlarge',
	'listeners:flightLookup',
	'listeners:flightReact',
	'listeners:guildCreate',
	'listeners:guildDeleted',
	'listeners:guildMemberAdd',
	'listeners:guildMemberRemove',
	'listeners:interactionCreate',
	'listeners:mentionReply',
	'listeners:messageDeleted',
	'listeners:messageQuote',
	'listeners:raw',
	'listeners:rolePanelReactionAdd',
	'listeners:rolePanelReactionRemove',
	'listeners:securityGuard',
	'listeners:shardDisconnect',
	'listeners:shardError',
	'listeners:shardReady',
	'listeners:shardReconnecting',
	'listeners:shardResume',
	'listeners:starboardReactionAdd',
	'listeners:starboardReactionRemove',
	'listeners:starboardReactionRemoveAll',
	'listeners:starboardReactionRemoveEmoji',
	'listeners:starboardSourceBulkDeleted',
	'listeners:starboardSourceDeleted',
	'listeners:tempVoiceChannelDelete',
	'listeners:tempVoiceReady',
	'listeners:tempVoiceState',
	'listeners:ttsMemberAnnounce',
	'listeners:voiceStateUpdate',
	'preconditions:CommandChannelAllowed',
	'preconditions:DJOrAlone',
	'preconditions:ManageGuild',
	'preconditions:MemberListenable',
	'preconditions:ModuleEnabled',
	'preconditions:NodeAvailable',
	'preconditions:OwnerOnly',
	'preconditions:SameVoiceChannel',
	'preconditions:SongPlaying',
	'preconditions:VoiceConnected'
];

const EXPECTED_COMMAND_CATEGORIES: string[] = [
	'Play This=음악',
	'Read Aloud=일반',
	'View Profile=일반',
	'announce=일반',
	'checkin=게임',
	'delivery=일반',
	'dev=개발',
	'emojimaker=일반',
	'filter=음악',
	'game=게임',
	'giveaway=일반',
	'help=일반',
	'horoscope=게임',
	'lyrics=음악',
	'music=음악',
	'nowplaying=음악',
	'pause=음악',
	'ping=일반',
	'play=음악',
	'playlist=음악',
	'previous=음악',
	'privacy=일반',
	'profile=일반',
	'purge=일반',
	'queue=음악',
	'repeat=음악',
	'say=일반',
	'seek=음악',
	'settings=일반',
	'skip=음악',
	'stop=음악',
	'tts=일반',
	'volume=음악',
	'weather=일반'
];

describe('sapphire piece inventory', () => {
	const pieces = collectPieces();

	it('has no duplicate <store>:<name> (Sapphire overwrites silently)', () => {
		const seen = new Map<string, string>();
		const duplicates: string[] = [];
		for (const piece of pieces) {
			const previous = seen.get(piece.key);
			if (previous) duplicates.push(`${piece.key} (${previous}, ${piece.file})`);
			seen.set(piece.key, piece.file);
		}
		const unexpected = duplicates.filter((d) => !KNOWN_DUPLICATES.includes(d.split(' ')[0]));
		expect(unexpected).toEqual([]);
		const stale = KNOWN_DUPLICATES.filter((key) => !duplicates.some((d) => d.startsWith(`${key} `)));
		expect(stale, 'KNOWN_DUPLICATES entry is no longer duplicated, delete it').toEqual([]);
	});

	it('matches the committed snapshot of <store>:<name>', () => {
		expect(pieces.map((p) => p.key).sort()).toEqual(EXPECTED_PIECES);
	});

	it('command categories (explicit, or derived from the folder under commands/) match the snapshot', () => {
		const commands = pieces.filter((p) => p.key.startsWith('commands:'));
		expect(commands.map((p) => `${p.key.slice('commands:'.length)}=${p.category}`).sort()).toEqual(EXPECTED_COMMAND_CATEGORIES);
	});

	it('PIECE_ROOTS lists every piece-bearing directory on disk', () => {
		expect(discoverPieceRoots()).toEqual([...PIECE_ROOTS].sort());
	});
});
