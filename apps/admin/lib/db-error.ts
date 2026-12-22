interface DbError {
  code?: string;
  message: string;
}

const MESSAGES: Record<string, string> = {
  '23502': 'A required field is missing.',
  '23503': 'One of the selected values no longer exists. Refresh the page and try again.',
  '23505': 'This record already exists.',
  '23514': 'One of the values is not allowed.',
  '22P02': 'One of the values has the wrong format.',
  '22003': 'One of the numbers is too large.',
};

/**
 * A message staff can act on. The database's own wording goes to the server log
 * only: it names tables and columns, and means nothing to the person reading it.
 */
export function readableDbError(error: DbError, action: string): string {
  console.error(`[admin] ${action} failed:`, error.code, error.message);
  const known = error.code ? MESSAGES[error.code] : undefined;
  return known ?? `We could not ${action}. Please try again, or contact support if it keeps happening.`;
}
