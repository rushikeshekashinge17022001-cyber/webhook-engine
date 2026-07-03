/**
 * Polls an async condition until it returns a truthy value or the timeout
 * elapses. The pipeline under test is genuinely asynchronous (HTTP request
 * returns before rule evaluation/action dispatch even starts), so these
 * e2e tests poll for the eventual state rather than asserting immediately.
 */
export async function waitFor<T>(
  fn: () => Promise<T | undefined | null | false>,
  options: {
    timeoutMs?: number;
    intervalMs?: number;
    description?: string;
  } = {},
): Promise<T> {
  const {
    timeoutMs = 15_000,
    intervalMs = 200,
    description = 'condition',
  } = options;
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const result = await fn();
      if (result) {
        return result;
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  const errorMessage =
    lastError instanceof Error ? lastError.message : JSON.stringify(lastError);
  const suffix = lastError ? ` (last error: ${errorMessage})` : '';
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ${description}${suffix}`,
  );
}
