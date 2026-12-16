import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { App } from "aws-cdk-lib";
import { AppStack, BudgetStack } from "../lib/stack.ts";

const file = path.join(import.meta.dirname, "../config.local.json");
if (!existsSync(file)) {
  throw new Error("Missing infra/config.local.json. Copy config.example.json to it and fill in alertEmail.");
}
const config = JSON.parse(readFileSync(file, "utf8")) as { alertEmail: string; appOrigin?: string };
if (!config.alertEmail?.includes("@") || config.alertEmail.endsWith("@example.com")) {
  throw new Error("Set alertEmail in infra/config.local.json to the address that should get the $10 budget alert.");
}

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: "us-east-1" };
const budget = new BudgetStack(app, "LifeOptimizerBudget", { env, alertEmail: config.alertEmail });
new AppStack(app, "LifeOptimizer", { env, appOrigin: config.appOrigin?.replace(/\/$/, "") }).addStackDependency(budget);
