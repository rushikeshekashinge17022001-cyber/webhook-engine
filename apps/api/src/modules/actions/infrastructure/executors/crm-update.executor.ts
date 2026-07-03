import { Injectable } from '@nestjs/common';
import axios from 'axios';
import {
  ActionExecutionResult,
  ActionExecutorStrategy,
} from '../../domain/strategies/action-executor.strategy';

/**
 * Updates a CRM record via an outbound HTTP POST — config.endpoint is the
 * CRM's webhook/API URL, config.recordIdField names the payload field
 * holding the record id to update (defaults to "id"), config.fields is the
 * literal field set to send. Same shape as NotifyExecutor deliberately:
 * both are "call an external HTTP endpoint with this event" integrations,
 * differing only in what they send and why — that's the point of the
 * strategy pattern, the processor and use-case don't care which one runs.
 */
@Injectable()
export class CrmUpdateExecutor implements ActionExecutorStrategy {
  readonly actionType = 'crmUpdate';

  async execute(
    config: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<ActionExecutionResult> {
    const endpoint =
      typeof config.endpoint === 'string' ? config.endpoint : undefined;
    if (!endpoint) {
      return {
        success: false,
        error: 'crmUpdate action config is missing "endpoint"',
      };
    }

    const recordIdField =
      typeof config.recordIdField === 'string' ? config.recordIdField : 'id';
    const recordId = payload[recordIdField];
    const fields = (config.fields as Record<string, unknown> | undefined) ?? {};

    try {
      const response = await axios.post(
        endpoint,
        { recordId, fields, payload },
        { timeout: 5000 },
      );
      return { success: true, output: { status: response.status, recordId } };
    } catch (error) {
      return { success: false, error: this.describeError(error) };
    }
  }

  private describeError(error: unknown): string {
    if (axios.isAxiosError(error)) {
      return error.response
        ? `CRM endpoint responded ${error.response.status}: ${JSON.stringify(error.response.data)}`
        : error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }
}
