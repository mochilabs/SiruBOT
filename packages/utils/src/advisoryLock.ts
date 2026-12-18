// Serializes count-then-insert caps: call inside a Prisma interactive transaction; the lock is released on commit or rollback.
export interface AdvisoryLockClient {
	$executeRaw(query: TemplateStringsArray, ...values: unknown[]): PromiseLike<number>;
}

export async function advisoryXactLock(tx: AdvisoryLockClient, key: string): Promise<void> {
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
