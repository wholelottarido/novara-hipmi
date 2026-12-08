import { defineConfig } from "vitest/config";

export default defineConfig({
  // Integration tests share one disposable database and the "latest event" rule: run files serially.
  test: { environment: "node", include: ["tests/**/*.test.ts"], fileParallelism: false }
});
