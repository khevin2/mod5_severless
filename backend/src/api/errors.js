export class ApiError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const fail = (statusCode, code, message, details) => {
  throw new ApiError(statusCode, code, message, details);
};
