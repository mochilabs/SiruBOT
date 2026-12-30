import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import type { DMChannel, Guild, NonThreadGuildBasedChannel, Role } from 'discord.js';

@ApplyOptions<Listener.Options>({ name: 'guildMirrorShardReady', event: Events.ShardReady })
export class GuildMirrorShardReadyListener extends Listener {
	public override run(shardId: number) {
		return this.container.guildMirror.syncShard(shardId);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorGuildCreate', event: Events.GuildCreate })
export class GuildMirrorGuildCreateListener extends Listener {
	public override run(guild: Guild) {
		this.container.guildMirror.guildChanged(guild.id);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorGuildAvailable', event: Events.GuildAvailable })
export class GuildMirrorGuildAvailableListener extends Listener {
	public override run(guild: Guild) {
		this.container.guildMirror.guildChanged(guild.id);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorGuildDelete', event: Events.GuildDelete })
export class GuildMirrorGuildDeleteListener extends Listener {
	public override run(guild: Guild) {
		this.container.guildMirror.guildChanged(guild.id);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorChannelCreate', event: Events.ChannelCreate })
export class GuildMirrorChannelCreateListener extends Listener {
	public override run(channel: NonThreadGuildBasedChannel) {
		this.container.guildMirror.guildChanged(channel.guildId);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorChannelUpdate', event: Events.ChannelUpdate })
export class GuildMirrorChannelUpdateListener extends Listener {
	public override run(before: DMChannel | NonThreadGuildBasedChannel, after: DMChannel | NonThreadGuildBasedChannel) {
		if (before.isDMBased() || after.isDMBased()) return;
		const same =
			before.name === after.name &&
			before.type === after.type &&
			before.parentId === after.parentId &&
			before.rawPosition === after.rawPosition;
		if (!same) this.container.guildMirror.guildChanged(after.guildId);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorChannelDelete', event: Events.ChannelDelete })
export class GuildMirrorChannelDeleteListener extends Listener {
	public override run(channel: DMChannel | NonThreadGuildBasedChannel) {
		if (!channel.isDMBased()) this.container.guildMirror.guildChanged(channel.guildId);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorRoleCreate', event: Events.GuildRoleCreate })
export class GuildMirrorRoleCreateListener extends Listener {
	public override run(role: Role) {
		this.container.guildMirror.guildChanged(role.guild.id);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorRoleUpdate', event: Events.GuildRoleUpdate })
export class GuildMirrorRoleUpdateListener extends Listener {
	public override run(before: Role, after: Role) {
		const same = before.name === after.name && before.color === after.color && before.rawPosition === after.rawPosition;
		if (!same) this.container.guildMirror.guildChanged(after.guild.id);
	}
}

@ApplyOptions<Listener.Options>({ name: 'guildMirrorRoleDelete', event: Events.GuildRoleDelete })
export class GuildMirrorRoleDeleteListener extends Listener {
	public override run(role: Role) {
		this.container.guildMirror.guildChanged(role.guild.id);
	}
}
