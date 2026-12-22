export function prismaErrorCode(error: unknown): string | null {
	if (error instanceof Error && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
		return (error as { code: string }).code;
	}
	return null;
}
