import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorHandler } from "../src/http/error-handler.js";
import { validate } from "../src/http/validate.js";

function validationApp() {
  const app = express();
  app.use(express.json({ limit: "100b" }));
  app.post(
    "/validate",
    validate(
      "body",
      z.object({
        email: z.email("Alamat email tidak valid."),
        amount: z.number().int().positive("Nominal harus lebih dari nol.")
      })
    ),
    (_request, response) => response.status(204).end()
  );
  app.use(errorHandler);
  return app;
}

describe("HTTP middleware", () => {
  it("returns field-level validation errors without echoing input", async () => {
    const response = await request(validationApp())
      .post("/validate")
      .send({ email: "secret-invalid-value", amount: -1 });

    expect(response.status).toBe(422);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Data yang dikirim belum valid.",
        fieldErrors: {
          email: ["Alamat email tidak valid."],
          amount: ["Nominal harus lebih dari nol."]
        }
      }
    });
    expect(JSON.stringify(response.body)).not.toContain("secret-invalid-value");
  });

  it("handles malformed JSON with a safe response", async () => {
    const response = await request(validationApp())
      .post("/validate")
      .set("content-type", "application/json")
      .send('{"email":');

    expect(response.status).toBe(400);
    const body = response.body as { error: { code: string } };
    expect(body.error.code).toBe("INVALID_JSON");
  });

  it("rejects payloads above the configured limit", async () => {
    const response = await request(validationApp())
      .post("/validate")
      .send({ email: `${"a".repeat(150)}@example.test`, amount: 1 });

    expect(response.status).toBe(413);
    const body = response.body as { error: { code: string } };
    expect(body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("maps an unreachable database to 503 DATABASE_UNAVAILABLE without leaking details", async () => {
    const app = express();
    app.use((request, _response, next) => {
      (request as unknown as { log: { error: () => void } }).log = { error: () => undefined };
      next();
    });
    app.get("/db", () => {
      throw Object.assign(new Error("Can't reach database server at 127.0.0.1:15432"), { code: "P1001", name: "PrismaClientKnownRequestError" });
    });
    app.use(errorHandler);
    const response = await request(app).get("/db");
    expect(response.status).toBe(503);
    expect(response.headers["retry-after"]).toBe("30");
    expect((response.body as { error: { code: string } }).error.code).toBe("DATABASE_UNAVAILABLE");
    expect(JSON.stringify(response.body)).not.toContain("15432");
  });
});
