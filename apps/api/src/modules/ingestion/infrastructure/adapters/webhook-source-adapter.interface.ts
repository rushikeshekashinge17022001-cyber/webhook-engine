export interface WebhookSourceAdapter {
  readonly source: string;

  verifySignature(
    rawBody: Buffer,
    headers: Record<string, string>,
    secret: string,
  ): boolean;

  extractEventType(
    headers: Record<string, string>,
    payload: Record<string, unknown>,
  ): string;

  /**
   * Prefer the source platform's own delivery/event id when it sends one
   * (stable across redeliveries of the *same* event) over a hash of the
   * body, since some platforms vary incidental fields (timestamps) between
   * redeliveries of what is logically the same event.
   */
  resolveIdempotencyKey(
    headers: Record<string, string>,
    rawBody: Buffer,
  ): string;

  /** Returns undefined when the platform has no natural correlation id — the generic per-request one (already resolved) is used instead. */
  resolveCorrelationId(headers: Record<string, string>): string | undefined;
}
