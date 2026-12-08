import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError, type FieldErrors } from "./app-error.js";

function zodFieldErrors(error: ZodError): FieldErrors {
  const errors: FieldErrors = {};

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form";
    errors[key] = [...(errors[key] ?? []), issue.message];
  }

  return errors;
}

// Prisma connectivity errors: database unreachable, connection timeout, server closed the connection.
const DATABASE_UNAVAILABLE_CODES = new Set(["P1001", "P1002", "P1017"]);

function isDatabaseUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  const name = "name" in error ? String((error as { name?: unknown }).name) : "";
  return (typeof code === "string" && DATABASE_UNAVAILABLE_CODES.has(code)) || name === "PrismaClientInitializationError";
}

function isEntityTooLarge(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.too.large"
  );
}

export const notFoundHandler: RequestHandler = (request, response) => {
  response.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Endpoint tidak ditemukan.",
      requestId: request.id
    }
  });
};

export const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  void _next;
  if (error instanceof ZodError) {
    response.status(422).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Data yang dikirim belum valid.",
        requestId: request.id,
        fieldErrors: zodFieldErrors(error)
      }
    });
    return;
  }

  if (error instanceof AppError) {
    if (error.retryAfterSeconds !== undefined) {
      response.setHeader("Retry-After", String(error.retryAfterSeconds));
    }
    response.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        requestId: request.id,
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {})
      }
    });
    return;
  }

  if (error instanceof SyntaxError && "body" in error) {
    response.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Format JSON tidak valid.",
        requestId: request.id
      }
    });
    return;
  }

  if (isEntityTooLarge(error)) {
    response.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Ukuran data melebihi batas yang diizinkan.",
        requestId: request.id
      }
    });
    return;
  }

  if (isDatabaseUnavailable(error)) {
    request.log.error({ err: error }, "database unavailable");
    response.setHeader("Retry-After", "30");
    response.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Layanan sedang tidak dapat terhubung ke database. Coba beberapa saat lagi.",
        requestId: request.id
      }
    });
    return;
  }

  request.log.error({ err: error }, "unhandled request error");
  response.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Terjadi kesalahan pada server.",
      requestId: request.id
    }
  });
};
