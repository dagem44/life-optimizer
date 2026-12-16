import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { beforeAll, describe, expect, it } from "vitest";
import { AppStack, BudgetStack } from "../lib/stack.ts";

const env = { account: "111111111111", region: "us-east-1" };
let app: Template;

beforeAll(() => {
  app = Template.fromStack(new AppStack(new App(), "T", { env, appOrigin: "https://main.example.amplifyapp.com" }));
}, 120_000);

describe("privacy", () => {
  it("keeps the photo bucket private and encrypted", () => {
    app.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
      },
      BucketEncryption: Match.anyValue(),
    });
  });

  it("puts every route behind sign-in", () => {
    const routes = Object.values(app.findResources("AWS::ApiGatewayV2::Route"));
    expect(routes).toHaveLength(4);
    for (const route of routes) expect(route.Properties.AuthorizationType).toBe("JWT");
  });

  it("does not let strangers create accounts", () => {
    app.hasResourceProperties("AWS::Cognito::UserPool", {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
    });
  });

  it("keeps data if the stack is deleted", () => {
    for (const type of ["AWS::DynamoDB::Table", "AWS::S3::Bucket", "AWS::Cognito::UserPool"]) {
      app.hasResource(type, { DeletionPolicy: "Retain" });
    }
  });
});

describe("cost", () => {
  it("alerts on a $10 month", () => {
    const budget = Template.fromStack(new BudgetStack(new App(), "B", { env, alertEmail: "a@b.co" }));
    budget.hasResourceProperties("AWS::Budgets::Budget", {
      Budget: { BudgetLimit: { Amount: 10, Unit: "USD" }, TimeUnit: "MONTHLY" },
    });
  });

  it("never retries a failed AI call behind his back", () => {
    app.hasResourceProperties("AWS::Lambda::EventInvokeConfig", { MaximumRetryAttempts: 0 });
  });
});
