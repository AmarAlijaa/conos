export class AppError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = new.target.name;
  }
}
/** Also used for "exists but not yours" so tenant boundaries never leak existence. */
export class NotFoundError extends AppError {
  constructor() { super("Not found", "NOT_FOUND"); }
}
export class ForbiddenError extends AppError {
  constructor() { super("You don't have permission to do that", "FORBIDDEN"); }
}
export class ConflictError extends AppError {
  constructor(message: string) { super(message, "CONFLICT"); }
}
export class InvalidInvitationError extends AppError {
  constructor() { super("This invitation is invalid, expired, or was sent to a different email", "INVALID_INVITATION"); }
}
export class RateLimitError extends AppError {
  constructor() { super("Too many attempts. Try again in a few minutes.", "RATE_LIMITED"); }
}
export class ValidationError extends AppError {
  constructor(message: string) { super(message, "VALIDATION"); }
}
