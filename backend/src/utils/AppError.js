export class AppError extends Error {
  constructor(message, statusCode = 500, details = null, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    // A machine-readable reason such as SUBSCRIPTION_EXPIRED, for the app to react to.
    if (code) this.errorCode = code;
    this.isOperational = true;
  }
}
