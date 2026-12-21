import request from "supertest";
import { createApp } from "../src/app.ts";

const app = createApp({ WEB_ORIGIN: "http://localhost:5173", NODE_ENV: "test" });

test("GET /health", async () => {
  const res = await request(app).get("/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});
