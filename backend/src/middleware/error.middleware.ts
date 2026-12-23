import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { ApiError } from "../lib/ApiError.js";
import { logger } from "../lib/logger.js";
import { mapKnownPrismaError } from "../lib/prismaErrors.js";

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof ZodError) {
    // `code` lets the frontend show a translated generic message instead of
    // this hardcoded English text (see frontend's Errors.VALIDATION_FAILED)
    // — the per-field `details` messages stay backend-authored/English
    // either way (not translated), since nothing in the frontend actually
    // displays them; they exist for field-level highlighting only.
    res.status(400).json({
      error: {
        message: "Validation failed",
        code: "VALIDATION_FAILED",
        details: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ error: { message: err.message, code: err.code, params: err.params } });
    return;
  }

  // The database was too busy: no free connection within the pool's
  // connectionTimeoutMillis, or Postgres cancelled a statement over the
  // statement_timeout (config/prisma.ts). A temporary condition, not a bug
  // in the request — 503 so clients/monitoring treat it as "retry later".
  if (isDatabaseTimeout(err)) {
    logger.error({ err }, "Database timeout");
    res.status(503).json({ error: { message: "Service temporarily unavailable", code: "DATABASE_BUSY" } });
    return;
  }

  // Known Prisma request errors no service handled (P2002/P2003/P2025 — see
  // mapKnownPrismaError) are a conflict or a missing row, not a server bug:
  // answered with 409/404 and logged at warn level only, so they don't land
  // in the admin ErrorLog (which persists logger.error calls).
  const prismaMapped = mapKnownPrismaError(err);
  if (prismaMapped) {
    logger.warn({ err }, "Unhandled Prisma request error mapped to a client response");
    res
      .status(prismaMapped.statusCode)
      .json({ error: { message: prismaMapped.message, code: prismaMapped.code } });
    return;
  }

  // Multer's own limit errors (file too large, too many files, unexpected
  // field) carry no HTTP status — without this they fell through to the 500
  // branch below and were persisted to ErrorLog, so any client could fill
  // that table just by uploading an oversized file.
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = err.code === "LIMIT_FILE_SIZE" ? "ფაილი ძალიან დიდია" : "ფაილის ატვირთვა ვერ მოხერხდა";
    res.status(status).json({ error: { message } });
    return;
  }

  // Client errors raised by Express's own middleware (body-parser: malformed
  // JSON = 400, oversized body = 413, unsupported charset = 415, ...) carry
  // `status`/`statusCode` < 500. They're the caller's fault, not a server
  // bug — same reasoning as Multer above: answering them as a logged 500 let
  // any unauthenticated request write an ErrorLog row. pino-http still logs
  // the request line itself, so nothing goes completely unrecorded.
  const clientStatus = clientErrorStatus(err);
  if (clientStatus) {
    res.status(clientStatus).json({ error: { message: "Bad request" } });
    return;
  }

  logger.error(err);
  res.status(500).json({ error: { message: "Internal server error" } });
}

function clientErrorStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, statusCode } = err as { status?: unknown; statusCode?: unknown };
  const value = typeof status === "number" ? status : typeof statusCode === "number" ? statusCode : null;
  return value !== null && value >= 400 && value < 500 ? value : null;
}

// pg's pool-acquire timeout and Postgres's query_canceled (57014) from
// statement_timeout — matched on code/message, since the driver adapter
// may wrap the original pg error.
function isDatabaseTimeout(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { code, message, cause } = err as { code?: unknown; message?: unknown; cause?: unknown };
  if (code === "57014") return true;
  if (
    typeof message === "string" &&
    (message.includes("timeout exceeded when trying to connect") ||
      message.includes("canceling statement due to statement timeout"))
  ) {
    return true;
  }
  return cause != null && cause !== err && isDatabaseTimeout(cause);
}
