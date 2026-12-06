import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { readConfig } from "../src/config.js";

const app = createApp(
  readConfig({ NODE_ENV: "test", PORT: "4000", FRONTEND_ORIGIN: "http://localhost:3001" })
);

describe("GET /api/v1/health", () => {
  it("returns the minimal health contract", async () => {
    const response = await request(app).get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { status: "ok" } });
    expect(response.headers["cache-control"]).toBe("no-store");
  });
});
