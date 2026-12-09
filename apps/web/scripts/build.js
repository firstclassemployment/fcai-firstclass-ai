const { execSync } = require("child_process");
const path = require("path");

// Schema-aware build:
// - DATABASE_URL=mysql://...  -> generate Prisma client from prisma/schema.mysql.prisma (Hostinger Business)
// - otherwise (sqlite/postgres) -> default prisma/schema.prisma (local dev + VPS/Docker)
const dbUrl = process.env.DATABASE_URL || "";
const schema = dbUrl.startsWith("mysql:") ? "prisma/schema.mysql.prisma" : "prisma/schema.prisma";
console.log(`[build] DATABASE_URL provider=${dbUrl.startsWith("mysql:") ? "mysql" : dbUrl.startsWith("postgresql:") ? "postgresql" : "sqlite/other"} -> generating client from ${schema}`);
execSync(`npx prisma generate --schema=${schema}`, { stdio: "inherit", cwd: path.join(__dirname, "..") });
execSync("npx next build", { stdio: "inherit", cwd: path.join(__dirname, "..") });
