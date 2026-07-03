import { Injectable } from '@nestjs/common';
import axios from 'axios';
import {
  ActionExecutionResult,
  ActionExecutorStrategy,
} from '../../domain/strategies/action-executor.strategy';

/**
 * Sends a notification via an outbound HTTP POST — config.url is the
 * destination (e.g. a Slack/Discord incoming webhook, or any test endpoint
 * like webhook.site). This is genuinely functional, not a simulated
 * always-succeeds stub: an unreachable/invalid url or a non-2xx response
 * fails for real, which is what exercises the retry → dead-letter path.
 */
@Injectable()
export class NotifyExecutor implements ActionExecutorStrategy {
  readonly actionType = 'notify';

  async execute(
    config: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<ActionExecutionResult> {
    const url = typeof config.url === 'string' ? config.url : undefined;
    if (!url) {
      return { success: false, error: 'notify action config is missing "url"' };
    }

    const message =
      typeof config.message === 'string'
        ? config.message
        : `Event received: ${JSON.stringify(payload)}`;

    try {
      const response = await axios.post(
        url,
        { text: message, payload },
        { timeout: 5000 },
      );
      return { success: true, output: { status: response.status } };
    } catch (error) {
      return { success: false, error: this.describeError(error) };
    }
  }

  private describeError(error: unknown): string {
    if (axios.isAxiosError(error)) {
      return error.response
        ? `notify webhook responded ${error.response.status}: ${JSON.stringify(error.response.data)}`
        : error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }
}
