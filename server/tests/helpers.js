import request from "supertest";
import { createApp } from "../src/app.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { env } from "../src/config/env.js";
import { Organization } from "../src/models/Organization.js";
import { User } from "../src/models/User.js";
import { Product } from "../src/models/Product.js";
import { AuditLog } from "../src/models/AuditLog.js";

export const app = createApp();

export async function setupTestDB() {
  await connectDB(env.mongoUri);
  await clearTestDB();
}

export async function clearTestDB() {
  await Promise.all([
    AuditLog.deleteMany({}),
    Product.deleteMany({}),
    User.deleteMany({}),
    Organization.deleteMany({}),
  ]);
}

export async function teardownTestDB() {
  await clearTestDB();
  await disconnectDB();
}

export async function registerOrgAdmin({
  organizationName,
  name,
  email,
  password = "Password123!",
}) {
  const res = await request(app).post("/api/auth/register").send({
    organizationName,
    name,
    email,
    password,
  });
  return res.body;
}

export async function createOrgUser(adminToken, { name, email, role = "staff", password = "Password123!" }) {
  const createRes = await request(app)
    .post("/api/users")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ name, email, role, password });

  const loginRes = await request(app).post("/api/auth/login").send({ email, password });
  return {
    user: createRes.body.user,
    token: loginRes.body.token,
  };
}
