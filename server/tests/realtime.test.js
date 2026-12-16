import http from "node:http";
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { io as ioClient } from "socket.io-client";
import { app, setupTestDB, clearTestDB, teardownTestDB, registerOrgAdmin } from "./helpers.js";
import { initSocketServer } from "../src/services/socketService.js";

describe("Socket.io authentication and per-organization rooms", () => {
  let httpServer;
  let ioServer;
  let baseUrl;

  beforeAll(async () => {
    await setupTestDB();
    httpServer = http.createServer(app);
    ioServer = initSocketServer(httpServer, "*");
    await new Promise((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const { port } = httpServer.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  beforeEach(clearTestDB);

  afterAll(async () => {
    if (ioServer) {
      ioServer.close();
    }
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await teardownTestDB();
  });

  it("rejects unauthenticated socket connections", async () => {
    const client = ioClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
    });

    const err = await new Promise((resolve) => {
      client.on("connect_error", resolve);
    });

    expect(err.message).toContain("Unauthorized");
    client.close();
  });

  it("delivers stock:updated and alert:low_stock only to the owning organization room", async () => {
    const orgA = await registerOrgAdmin({
      organizationName: "Socket Org A",
      name: "Admin A",
      email: "a@socket.test",
    });

    const orgB = await registerOrgAdmin({
      organizationName: "Socket Org B",
      name: "Admin B",
      email: "b@socket.test",
    });

    const socketA = ioClient(baseUrl, {
      transports: ["websocket"],
      auth: { token: orgA.token },
      reconnection: false,
    });

    const socketB = ioClient(baseUrl, {
      transports: ["websocket"],
      auth: { token: orgB.token },
      reconnection: false,
    });

    await Promise.all([
      new Promise((resolve) => socketA.on("connected", resolve)),
      new Promise((resolve) => socketB.on("connected", resolve)),
    ]);

    const eventsA = [];
    const eventsB = [];

    socketA.on("stock:updated", (payload) => eventsA.push({ event: "stock:updated", payload }));
    socketA.on("alert:low_stock", (payload) => eventsA.push({ event: "alert:low_stock", payload }));

    socketB.on("stock:updated", (payload) => eventsB.push({ event: "stock:updated", payload }));
    socketB.on("alert:low_stock", (payload) => eventsB.push({ event: "alert:low_stock", payload }));

    // Create product in Org A with stock 6, reorderLevel 4
    const prodRes = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${orgA.token}`)
      .send({
        name: "Ethernet Switch",
        sku: "SW-8P",
        category: "Networking",
        stock: 6,
        reorderLevel: 4,
      });

    // Adjust Org A product stock down to 3 (<= reorderLevel 4)
    const adjustRes = await request(app)
      .post(`/api/products/${prodRes.body.product._id}/adjust`)
      .set("Authorization", `Bearer ${orgA.token}`)
      .send({ type: "out", quantity: 3, reason: "Branch deployment" });

    expect(adjustRes.status).toBe(200);

    // Wait briefly for socket propagation
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(eventsA.some((e) => e.event === "stock:updated" && e.payload.product.stock === 3)).toBe(
      true
    );
    expect(eventsA.some((e) => e.event === "alert:low_stock" && e.payload.sku === "SW-8P")).toBe(
      true
    );
    expect(eventsB).toHaveLength(0);

    socketA.close();
    socketB.close();
  });
});
