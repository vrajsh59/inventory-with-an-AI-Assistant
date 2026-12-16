import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { app, setupTestDB, clearTestDB, teardownTestDB, registerOrgAdmin } from "./helpers.js";
import { Product } from "../src/models/Product.js";
import { AuditLog } from "../src/models/AuditLog.js";

describe("Concurrency and atomic stock integrity", () => {
  beforeAll(setupTestDB);
  beforeEach(clearTestDB);
  afterAll(teardownTestDB);

  it("prevents negative stock when 25 parallel decrement requests arrive simultaneously", async () => {
    const { token } = await registerOrgAdmin({
      organizationName: "Concurrency Corp",
      name: "Alice Admin",
      email: "alice@concurrency.test",
    });

    const createRes = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "USB-C Dock",
        sku: "DOCK-01",
        category: "Hardware",
        stock: 5,
        reorderLevel: 2,
      });

    expect(createRes.status).toBe(201);
    const productId = createRes.body.product._id;

    // Fire 25 parallel stock-out requests of quantity 1 each against initial stock = 5
    const requests = Array.from({ length: 25 }, (_, idx) =>
      request(app)
        .post(`/api/products/${productId}/adjust`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          type: "out",
          quantity: 1,
          reason: `Parallel order #${idx + 1}`,
        })
    );

    const responses = await Promise.all(requests);
    const succeeded = responses.filter((r) => r.status === 200);
    const rejected = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(5);
    expect(rejected).toHaveLength(20);

    // Final stock in DB must be exactly 0 (never negative)
    const product = await Product.findById(productId).lean();
    expect(product.stock).toBe(0);

    // Audit log must contain initial stock-in (1) + exactly 5 stock-out entries
    const outLogs = await AuditLog.find({ productId, type: "out" })
      .sort({ beforeStock: -1 })
      .lean();
    expect(outLogs).toHaveLength(5);
    expect(outLogs.map((l) => [l.beforeStock, l.afterStock])).toEqual([
      [5, 4],
      [4, 3],
      [3, 2],
      [2, 1],
      [1, 0],
    ]);
  });

  it("handles parallel multi-unit decrements without overselling", async () => {
    const { token } = await registerOrgAdmin({
      organizationName: "Bulk Warehouse",
      name: "Bob Admin",
      email: "bob@bulk.test",
    });

    const createRes = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Server Rack",
        sku: "RACK-99",
        category: "Infrastructure",
        stock: 10,
        reorderLevel: 3,
      });

    const productId = createRes.body.product._id;

    // 10 parallel requests each trying to decrement 4 units from 10 available -> at most 2 succeed
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/products/${productId}/adjust`)
          .set("Authorization", `Bearer ${token}`)
          .send({ type: "out", quantity: 4 })
      )
    );

    const succeeded = responses.filter((r) => r.status === 200);
    const rejected = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(2);
    expect(rejected).toHaveLength(8);

    const product = await Product.findById(productId).lean();
    expect(product.stock).toBe(2);
  });
});
