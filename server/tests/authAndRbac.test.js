import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import {
  app,
  setupTestDB,
  clearTestDB,
  teardownTestDB,
  registerOrgAdmin,
  createOrgUser,
} from "./helpers.js";

describe("Authentication, RBAC, and CSV export", () => {
  beforeAll(setupTestDB);
  beforeEach(clearTestDB);
  afterAll(teardownTestDB);

  it("rejects unauthenticated and invalid JWT requests", async () => {
    const noAuth = await request(app).get("/api/products");
    expect(noAuth.status).toBe(401);

    const badJwt = await request(app)
      .get("/api/products")
      .set("Authorization", "Bearer invalid.jwt.token");
    expect(badJwt.status).toBe(401);
  });

  it("enforces Admin vs Staff permissions accurately", async () => {
    const admin = await registerOrgAdmin({
      organizationName: "RBAC Logistics",
      name: "Admin User",
      email: "admin@rbac.test",
    });

    const staff = await createOrgUser(admin.token, {
      name: "Staff User",
      email: "staff@rbac.test",
      role: "staff",
    });

    // Admin creates product
    const prodRes = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: "Pallet Jack",
        sku: "PJ-100",
        category: "Equipment",
        stock: 10,
        reorderLevel: 3,
      });
    expect(prodRes.status).toBe(201);
    const productId = prodRes.body.product._id;

    // Staff CANNOT create, update, delete products, or list users
    const staffCreate = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${staff.token}`)
      .send({ name: "Forklift", sku: "FL-1", category: "Equipment", stock: 1, reorderLevel: 1 });
    expect(staffCreate.status).toBe(403);

    const staffPatch = await request(app)
      .patch(`/api/products/${productId}`)
      .set("Authorization", `Bearer ${staff.token}`)
      .send({ name: "Renamed" });
    expect(staffPatch.status).toBe(403);

    const staffDelete = await request(app)
      .delete(`/api/products/${productId}`)
      .set("Authorization", `Bearer ${staff.token}`);
    expect(staffDelete.status).toBe(403);

    const staffUsers = await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${staff.token}`);
    expect(staffUsers.status).toBe(403);

    // Staff CAN view products, adjust stock, and export CSV
    const staffView = await request(app)
      .get("/api/products")
      .set("Authorization", `Bearer ${staff.token}`);
    expect(staffView.status).toBe(200);
    expect(staffView.body.items).toHaveLength(1);

    const staffAdjust = await request(app)
      .post(`/api/products/${productId}/adjust`)
      .set("Authorization", `Bearer ${staff.token}`)
      .send({ type: "out", quantity: 2, reason: "Floor dispatch" });
    expect(staffAdjust.status).toBe(200);
    expect(staffAdjust.body.product.stock).toBe(8);

    const csvRes = await request(app)
      .get("/api/products/export")
      .set("Authorization", `Bearer ${staff.token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.text).toContain("Pallet Jack,PJ-100,Equipment,8,3,Healthy");
  });
});
