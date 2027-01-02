import { z } from 'zod';

/** Redis 해시. 샤드 ID 필드마다 소유 프로세스를, meta 필드에 기록을 믿어도 되는 기한을 담아요. 봇과 매니저가 같은 Redis를 써야 해요. */
export const SHARD_ASSIGNMENTS_KEY = 'sirubot:shard-assignments';
export const SHARD_ASSIGNMENTS_META_FIELD = 'meta';

export const ShardAssignmentSchema = z.object({
	instanceId: z.string(),
	handoverMs: z.number().positive()
});
export type ShardAssignment = z.infer<typeof ShardAssignmentSchema>;

export const ShardAssignmentsMetaSchema = z.object({
	shardCount: z.number().int().positive(),
	validUntil: z.number()
});
export type ShardAssignmentsMeta = z.infer<typeof ShardAssignmentsMetaSchema>;

// 그사이 다른 프로세스가 받은 샤드는 지우지 않아요.
const RELEASE_SCRIPT = `
local released = 0
for i = 2, #ARGV do
  local raw = redis.call('HGET', KEYS[1], ARGV[i])
  if raw then
    local ok, record = pcall(cjson.decode, raw)
    if ok and type(record) == 'table' and record.instanceId == ARGV[1] then
      released = released + redis.call('HDEL', KEYS[1], ARGV[i])
    end
  end
end
return released
`;

export interface ScriptRunner {
	eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

/** `instanceId`가 게이트웨이를 닫은 뒤에만 불러요. 지운 샤드는 바로 다른 프로세스가 받아요. */
export async function releaseShardAssignments(redis: ScriptRunner, instanceId: string, shardIds: number[]): Promise<number> {
	if (shardIds.length === 0) return 0;
	return Number(await redis.eval(RELEASE_SCRIPT, { keys: [SHARD_ASSIGNMENTS_KEY], arguments: [instanceId, ...shardIds.map(String)] }));
}
