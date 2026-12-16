import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { app, setupTestDB, clearTestDB, teardownTestDB, registerOrgAdmin } from "./helpers.js";

describe("Multi-tenant organization isolation", () => {
  beforeAll(setupTestDB);
  beforeEach(clearTestDB);
  afterAll(teardownTestDB);

  it("prevents Organization A from reading, modifying, or exporting Organization B data", async () => {
    const orgA = await registerOrgAdmin({
      organizationName: "Organization Alpha",
      name: "Alpha Admin",
      email: "admin@alpha.test",
    });

    const orgB = await registerOrgAdmin({
      organizationName: "Organization Beta",
      name: "Beta Admin",
      email: "admin@beta.test",
    });

    // Org B creates a secret product and adjusts its stock
    const createB = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${orgB.token}`)
      .send({
        name: "Beta Secret Prototype",
        sku: "BETA-SECRET-01",
        category: "R&D",
        stock: 25,
        reorderLevel: 5,
      });

    expect(createB.status).toBe(201);
    const productBId = createB.body.product._id;

    // Org A lists products -> must see 0 products
    const listA = await request(app)
      .get("/api/products")
      .set("Authorization", `Bearer ${orgA.token}`);
    expect(listA.status).toBe(200);
    expect(listA.body.items).toHaveLength(0);

    // Org A tries to read Org B's product by ID -> 404
    const getBByA = await request(app)
      .get(`/api/products/${productBId}`)
      .set("Authorization", `Bearer ${orgA.token}`);
    expect(getBByA.status).toBe(404);

    // Org A tries to update Org B's product -> 404
    const patchBByA = await request(app)
      .patch(`/api/products/${productBId}`)
      .set("Authorization", `Bearer ${orgA.token}`)
      .send({ name: "Hijacked" });
    expect(patchBByA.status).toBe(404);

    // Org A tries to adjust Org B's stock -> 404
    const adjustBByA = await request(app)
      .post(`/api/products/${productBId}/adjust`)
      .set("Authorization", `Bearer ${orgA.token}`)
      .send({ type: "out", quantity: 5 });
    expect(adjustBByA.status).toBe(404);

    // Org A tries to delete Org B's product -> 404
    const deleteBByA = await request(app)
      .delete(`/api/products/${productBId}`)
      .set("Authorization", `Bearer ${orgA.token}`);
    expect(deleteBByA.status).toBe(404);

    // Org A queries audit logs, analytics, users, CSV export, and AI assistant -> zero Org B data
    const auditA = await request(app)
      .get("/api/audit-logs")
      .set("Authorization", `Bearer ${orgA.token}`);
    expect(auditA.status).toBe(200);
    expect(auditA.body.items).toHaveLength(0);

    const analyticsA = await request(app)
      .get("/api/analytics/stock-movement")
      .set("Authorization", `Bearer ${orgA.token}`);
    expect(analyticsA.status).toBe(200);
    expect(analyticsA.body.stats.totalProducts).toBe(0);

    const exportA = await request(app)
      .get("/api/products/export")
      .set("Authorization", `Bearer ${orgA.token}`);
    expect(exportA.status).toBe(200);
    expect(exportA.text).not.toContain("BETA-SECRET-01");

    const aiA = await request(app)
      .post("/api/ai/ask")
      .set("Authorization", `Bearer ${orgA.token}`)
      .send({ question: "Show me an inventory summary" });
    expect(aiA.status).toBe(200);
    expect(aiA.body.data.summary.totalProducts).toBe(0);

    // Confirm Org B's product is completely intact
    const verifyB = await request(app)
      .get(`/api/products/${productBId}`)
      .set("Authorization", `Bearer ${orgB.token}`);
    expect(verifyB.status).toBe(200);
    expect(verifyB.body.product.stock).toBe(25);
  });
});
