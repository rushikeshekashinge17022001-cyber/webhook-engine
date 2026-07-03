/** [field spec, index options] tuple, matching Mongoose's Schema#index(fields, options) signature. */
export type IndexSpec = [Record<string, 1 | -1>, Record<string, unknown>?];
