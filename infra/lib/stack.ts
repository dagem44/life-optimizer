import * as path from "node:path";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { CorsHttpMethod, HttpApi, HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";
import { AccountRecovery, UserPool } from "aws-cdk-lib/aws-cognito";
import { AttributeType, BillingMode, Table, TableEncryption } from "aws-cdk-lib/aws-dynamodb";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Architecture, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { BlockPublicAccess, Bucket, BucketEncryption, HttpMethods } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

export const LOCAL_ORIGIN = "http://localhost:5173";
export const MODEL_ID = "anthropic.claude-opus-5-5";

/** Deployed first and on its own, so the spending alert exists before anything can spend. */
export class BudgetStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps & { alertEmail: string }) {
    super(scope, id, props);
    const alert = (notificationType: "ACTUAL" | "FORECASTED", threshold: number) => ({
      notification: { notificationType, threshold, thresholdType: "PERCENTAGE", comparisonOperator: "GREATER_THAN" },
      subscribers: [{ subscriptionType: "EMAIL", address: props.alertEmail }],
    });
    new CfnBudget(this, "Monthly", {
      budget: {
        budgetName: "life-optimizer-monthly",
        budgetType: "COST",
        timeUnit: "MONTHLY",
        budgetLimit: { amount: 10, unit: "USD" },
      },
      notificationsWithSubscribers: [alert("ACTUAL", 50), alert("ACTUAL", 100), alert("FORECASTED", 100)],
    });
  }
}

export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps & { appOrigin?: string }) {
    super(scope, id, props);
    const origins = [LOCAL_ORIGIN, ...(props.appOrigin ? [props.appOrigin] : [])];

    // One account, created by hand from the README. Nobody can sign themselves up.
    const users = new UserPool(this, "Users", {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      accountRecovery: AccountRecovery.EMAIL_ONLY,
      passwordPolicy: { minLength: 12, requireSymbols: false },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const webClient = users.addClient("Web", {
      authFlows: { userSrp: true },
      preventUserExistenceErrors: true,
      refreshTokenValidity: Duration.days(30),
    });

    const table = new Table(this, "Data", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      sortKey: { name: "sk", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      encryption: TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const photos = new Bucket(this, "Photos", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
      cors: [{ allowedMethods: [HttpMethods.PUT], allowedOrigins: origins, allowedHeaders: ["content-type"] }],
    });

    const fn = (name: string, timeout: Duration, environment: Record<string, string>) =>
      new NodejsFunction(this, name, {
        entry: path.join(import.meta.dirname, `../lambda/${name.toLowerCase()}.ts`),
        runtime: Runtime.NODEJS_24_X,
        architecture: Architecture.ARM_64,
        memorySize: 512,
        timeout,
        environment: { TABLE_NAME: table.tableName, ...environment },
        logGroup: new LogGroup(this, `${name}Logs`, {
          retention: RetentionDays.ONE_MONTH,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
        depsLockFilePath: path.join(import.meta.dirname, "../../package-lock.json"),
        bundling: { minify: true },
      });

    const coach = fn("Coach", Duration.minutes(4), { MODEL_ID });
    // A failed run is recorded on the debrief for him to retry. Silent retries would double the AI bill.
    coach.configureAsyncInvoke({ retryAttempts: 0 });
    coach.addToRolePolicy(
      new PolicyStatement({
        actions: ["bedrock-mantle:CreateInference"],
        resources: [this.formatArn({ service: "bedrock-mantle", resource: "project", resourceName: "*" })],
      }),
    );
    table.grantReadWriteData(coach);

    const api = fn("Api", Duration.seconds(15), {
      PHOTO_BUCKET: photos.bucketName,
      COACH_FUNCTION: coach.functionName,
    });
    table.grantReadWriteData(api);
    photos.grantRead(api, "photos/*");
    photos.grantPut(api, "photos/*");
    coach.grantInvoke(api);

    const http = new HttpApi(this, "Http", {
      defaultAuthorizer: new HttpUserPoolAuthorizer("SignedIn", users, { userPoolClients: [webClient] }),
      corsPreflight: {
        allowOrigins: origins,
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.PUT, CorsHttpMethod.POST, CorsHttpMethod.DELETE],
        allowHeaders: ["authorization", "content-type"],
        maxAge: Duration.hours(1),
      },
    });
    // Methods are listed rather than ANY so the sign-in check never catches CORS preflights.
    http.addRoutes({
      path: "/{proxy+}",
      methods: [HttpMethod.GET, HttpMethod.PUT, HttpMethod.POST, HttpMethod.DELETE],
      integration: new HttpLambdaIntegration("ApiIntegration", api),
    });

    new CfnOutput(this, "ApiUrl", { value: http.apiEndpoint });
    new CfnOutput(this, "UserPoolId", { value: users.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: webClient.userPoolClientId });
  }
}
