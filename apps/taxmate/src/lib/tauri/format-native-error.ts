/** Submission and PDF export commands can include a diagnostic log path. */
export function formatNativeError(error: unknown): string {
	if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
		const path = 'logPath' in error && error.logPath;
		return path ? `${error.message} Log: ${path}` : error.message;
	}
	return error instanceof Error ? error.message : String(error);
}
