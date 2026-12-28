import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { normalizeShoperShopHost } from "../src/utils/shopUrl";

describe("normalizeShoperShopHost", () => {
  it("accepts valid public DNS shop hostnames and URLs", () => {
    expect(normalizeShoperShopHost("devshop-144794.shoparena.pl")).toBe("devshop-144794.shoparena.pl");
    expect(normalizeShoperShopHost("sklep.example.com")).toBe("sklep.example.com");
    expect(normalizeShoperShopHost("https://SKLEP.Example.com/")).toBe("sklep.example.com");
    expect(normalizeShoperShopHost("https://sklep.example.com:443")).toBe("sklep.example.com");
  });

  it("rejects SSRF targets, IPs, internal hosts, custom ports, credentials, paths, and queries", () => {
    const invalidInputs = [
      "",
      "   ",
      "localhost",
      "idoxxy-prod-backend",
      "postgres",
      "127.0.0.1",
      "169.254.169.254",
      "http://169.254.169.254/",
      "[::1]",
      "shop.local",
      "db.internal",
      "app.lan",
      "router.home.arpa",
      "evil.com/phishing#",
      "evil.com/admin",
      "evil.com?x=1",
      "evil.com#frag",
      "evil.com@shop.pl",
      "user:pass@shop.pl",
      "shop.pl:8080",
      "ftp://shop.pl",
      "shop.pl\nEvil-Header: 1",
      " shop.pl ",
    ];

    for (const input of invalidInputs) {
      expect(normalizeShoperShopHost(input), `expected null for "${input}"`).toBeNull();
    }
  });
});

describe("OAuth / install shop_url validation", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    vi.resetModules();
    process.env.DATABASE_PATH = path.join(os.tmpdir(), `idoxxy-test-hardening-${randomUUID()}.db`);
    const { createApp } = await import("../src/app");
    server = createServer(createApp());
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("rejects invalid shop_url with 400 on GET /install", async () => {
    const res = await fetch(`${baseUrl}/install?shop_url=169.254.169.254`, { redirect: "manual" });
    expect(res.status).toBe(400);
  });

  it("rejects invalid shop_url with 400 on GET /oauth/callback", async () => {
    const res = await fetch(
      `${baseUrl}/oauth/callback?code=abc&shop_url=${encodeURIComponent("idoxxy-prod-backend:8080")}`,
      { redirect: "manual" },
    );
    expect(res.status).toBe(400);
  });

  it("rejects invalid shop_url with 400 on GET /settings?action=install", async () => {
    const res = await fetch(
      `${baseUrl}/settings?action=install&auth_code=abc&shop_url=${encodeURIComponent("127.0.0.1")}`,
      { redirect: "manual" },
    );
    expect(res.status).toBe(400);
  });
});
