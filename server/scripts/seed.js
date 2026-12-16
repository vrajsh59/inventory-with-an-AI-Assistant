import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { Organization } from "../src/models/Organization.js";
import { User } from "../src/models/User.js";
import { Product } from "../src/models/Product.js";
import { AuditLog } from "../src/models/AuditLog.js";

function daysAgo(days, hoursOffset = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(10 + hoursOffset, 15, 0, 0);
  return d;
}

async function seed() {
  await connectDB(env.mongoUri);
  console.log(`Seeding database: ${env.mongoUri}`);

  await Promise.all([
    AuditLog.deleteMany({}),
    Product.deleteMany({}),
    User.deleteMany({}),
    Organization.deleteMany({}),
  ]);

  const passwordHash = await bcrypt.hash("Password123!", 10);

  const [acmeOrg, globexOrg] = await Organization.create([
    { name: "Acme Hardware Co.", slug: "acme-hardware" },
    { name: "Globex Medical Supply", slug: "globex-medical" },
  ]);

  const [acmeAdmin, acmeStaff, globexAdmin, globexStaff] = await User.create([
    {
      organizationId: acmeOrg._id,
      name: "Maya Chen (Admin)",
      email: "admin@acme.demo",
      passwordHash,
      role: "admin",
    },
    {
      organizationId: acmeOrg._id,
      name: "Liam Patel (Staff)",
      email: "staff@acme.demo",
      passwordHash,
      role: "staff",
    },
    {
      organizationId: globexOrg._id,
      name: "Elena Rostova (Admin)",
      email: "admin@globex.demo",
      passwordHash,
      role: "admin",
    },
    {
      organizationId: globexOrg._id,
      name: "Noah Brooks (Staff)",
      email: "staff@globex.demo",
      passwordHash,
      role: "staff",
    },
  ]);

  const acmeProducts = await Product.create([
    {
      organizationId: acmeOrg._id,
      name: "USB-C Thunderbolt Dock",
      sku: "ACM-DOCK-01",
      category: "Electronics",
      stock: 42,
      reorderLevel: 15,
    },
    {
      organizationId: acmeOrg._id,
      name: "24-Port PoE+ Switch",
      sku: "ACM-NET-24",
      category: "Networking",
      stock: 6,
      reorderLevel: 10,
    },
    {
      organizationId: acmeOrg._id,
      name: "Thermal Shipping Labels (500pk)",
      sku: "ACM-PKG-500",
      category: "Packaging",
      stock: 3,
      reorderLevel: 12,
    },
    {
      organizationId: acmeOrg._id,
      name: "Wireless Barcode Scanner",
      sku: "ACM-SCN-09",
      category: "Electronics",
      stock: 19,
      reorderLevel: 8,
    },
    {
      organizationId: acmeOrg._id,
      name: "Cat6a Shielded Cable (100m)",
      sku: "ACM-CBL-100",
      category: "Networking",
      stock: 0,
      reorderLevel: 5,
    },
    {
      organizationId: acmeOrg._id,
      name: "Heavy-Duty Tape Dispenser",
      sku: "ACM-TLS-14",
      category: "Packaging",
      stock: 28,
      reorderLevel: 10,
    },
    {
      organizationId: acmeOrg._id,
      name: "Precision Torque Driver Kit",
      sku: "ACM-TLS-33",
      category: "Tools",
      stock: 14,
      reorderLevel: 6,
    },
    {
      organizationId: acmeOrg._id,
      name: "Rackmount UPS 1500VA",
      sku: "ACM-PWR-15",
      category: "Electronics",
      stock: 9,
      reorderLevel: 5,
    },
  ]);

  const globexProducts = await Product.create([
    {
      organizationId: globexOrg._id,
      name: "Nitrile Exam Gloves (Box/100)",
      sku: "GLX-GLV-100",
      category: "PPE",
      stock: 120,
      reorderLevel: 40,
    },
    {
      organizationId: globexOrg._id,
      name: "Infrared Thermometer",
      sku: "GLX-THM-02",
      category: "Diagnostics",
      stock: 7,
      reorderLevel: 10,
    },
    {
      organizationId: globexOrg._id,
      name: "Sterile Gauze Pads (200pk)",
      sku: "GLX-GAU-200",
      category: "Consumables",
      stock: 55,
      reorderLevel: 20,
    },
    {
      organizationId: globexOrg._id,
      name: "Pulse Oximeter Pro",
      sku: "GLX-OXI-08",
      category: "Diagnostics",
      stock: 18,
      reorderLevel: 8,
    },
  ]);

  // Seed realistic 6-day audit movement history for Acme
  const acmeAuditDocs = [
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[0]._id,
      productName: acmeProducts[0].name,
      productSku: acmeProducts[0].sku,
      userId: acmeAdmin._id,
      userName: acmeAdmin.name,
      type: "in",
      quantity: 50,
      beforeStock: 0,
      afterStock: 50,
      reason: "Supplier PO #4412",
      createdAt: daysAgo(5, 0),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[0]._id,
      productName: acmeProducts[0].name,
      productSku: acmeProducts[0].sku,
      userId: acmeStaff._id,
      userName: acmeStaff.name,
      type: "out",
      quantity: 8,
      beforeStock: 50,
      afterStock: 42,
      reason: "Customer fulfillment batch #19",
      createdAt: daysAgo(4, 2),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[1]._id,
      productName: acmeProducts[1].name,
      productSku: acmeProducts[1].sku,
      userId: acmeAdmin._id,
      userName: acmeAdmin.name,
      type: "in",
      quantity: 18,
      beforeStock: 0,
      afterStock: 18,
      reason: "Initial rack inventory",
      createdAt: daysAgo(3, 1),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[1]._id,
      productName: acmeProducts[1].name,
      productSku: acmeProducts[1].sku,
      userId: acmeStaff._id,
      userName: acmeStaff.name,
      type: "out",
      quantity: 12,
      beforeStock: 18,
      afterStock: 6,
      reason: "Data center install",
      createdAt: daysAgo(2, 3),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[2]._id,
      productName: acmeProducts[2].name,
      productSku: acmeProducts[2].sku,
      userId: acmeAdmin._id,
      userName: acmeAdmin.name,
      type: "in",
      quantity: 25,
      beforeStock: 0,
      afterStock: 25,
      reason: "Restock delivery",
      createdAt: daysAgo(2, 0),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[2]._id,
      productName: acmeProducts[2].name,
      productSku: acmeProducts[2].sku,
      userId: acmeStaff._id,
      userName: acmeStaff.name,
      type: "out",
      quantity: 22,
      beforeStock: 25,
      afterStock: 3,
      reason: "High volume shipping week",
      createdAt: daysAgo(1, 4),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[3]._id,
      productName: acmeProducts[3].name,
      productSku: acmeProducts[3].sku,
      userId: acmeAdmin._id,
      userName: acmeAdmin.name,
      type: "in",
      quantity: 24,
      beforeStock: 0,
      afterStock: 24,
      reason: "Quarterly restock",
      createdAt: daysAgo(1, 1),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[3]._id,
      productName: acmeProducts[3].name,
      productSku: acmeProducts[3].sku,
      userId: acmeStaff._id,
      userName: acmeStaff.name,
      type: "out",
      quantity: 5,
      beforeStock: 24,
      afterStock: 19,
      reason: "Warehouse floor allocation",
      createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
    },
    {
      organizationId: acmeOrg._id,
      productId: acmeProducts[4]._id,
      productName: acmeProducts[4].name,
      productSku: acmeProducts[4].sku,
      userId: acmeStaff._id,
      userName: acmeStaff.name,
      type: "out",
      quantity: 5,
      beforeStock: 5,
      afterStock: 0,
      reason: "Field wiring dispatch",
      createdAt: new Date(Date.now() - 90 * 60 * 1000),
    },
  ];

  const globexAuditDocs = [
    {
      organizationId: globexOrg._id,
      productId: globexProducts[0]._id,
      productName: globexProducts[0].name,
      productSku: globexProducts[0].sku,
      userId: globexAdmin._id,
      userName: globexAdmin.name,
      type: "in",
      quantity: 150,
      beforeStock: 0,
      afterStock: 150,
      reason: "Medical distributor restock",
      createdAt: daysAgo(2, 1),
    },
    {
      organizationId: globexOrg._id,
      productId: globexProducts[0]._id,
      productName: globexProducts[0].name,
      productSku: globexProducts[0].sku,
      userId: globexStaff._id,
      userName: globexStaff.name,
      type: "out",
      quantity: 30,
      beforeStock: 150,
      afterStock: 120,
      reason: "Clinic order #882",
      createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
    },
    {
      organizationId: globexOrg._id,
      productId: globexProducts[1]._id,
      productName: globexProducts[1].name,
      productSku: globexProducts[1].sku,
      userId: globexStaff._id,
      userName: globexStaff.name,
      type: "out",
      quantity: 6,
      beforeStock: 13,
      afterStock: 7,
      reason: "Triage kit assembly",
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
  ];

  await AuditLog.insertMany([...acmeAuditDocs, ...globexAuditDocs]);

  console.log("Seed complete!");
  console.log("Demo Accounts (password for all: Password123!):");
  console.log("  Acme Admin : admin@acme.demo");
  console.log("  Acme Staff : staff@acme.demo");
  console.log("  Globex Admin: admin@globex.demo");
  console.log("  Globex Staff: staff@globex.demo");

  await disconnectDB();
}

seed().catch(async (err) => {
  console.error("Seed failed:", err);
  await disconnectDB();
  process.exit(1);
});
