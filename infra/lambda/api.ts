// The whole HTTP API. Every route sits behind the Cognito authorizer, and the
// user id comes only from the verified token.
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { z } from "zod";
import { demoItems } from "../../shared/demo.ts";
import { addDays, buildDay, isDemo, itemKey, jobState, withoutDemo } from "../../shared/logic.ts";
import { debriefSchema, itemSchema, type DayState, type Item, type PhotoSlot } from "../../shared/schema.ts";
import type { CoachJob } from "./coach.ts";
import { allItems, deleteItem, getItem, loadDayItems, putItem, writeMany } from "./db.ts";

// By default the SDK signs a checksum of an empty body into upload links, which
// makes S3 reject the browser's real upload.
const s3 = new S3Client({ requestChecksumCalculation: "WHEN_REQUIRED" });
const lambda = new LambdaClient({});
const Bucket = process.env.PHOTO_BUCKET!;

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const debriefRequest = z.object({ date: dateSchema, answers: debriefSchema.shape.answers.min(1) });
const planRequest = z.object({ date: dateSchema });
const photoRequest = z.object({ slot: z.enum(["current", "target"]) });
const deletableKey = z.string().regex(/^(GOAL|FOOD|WEIGHT|INSIGHT|MISSION|SECTION|PERSON|TALK)#[A-Za-z0-9#_-]+$/);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const json = (statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

async function signPhotos(user: string, items: Item[]): Promise<DayState["photoUrls"]> {
  const photos = items.find((i) => i.kind === "profile")?.photos ?? {};
  const urls: DayState["photoUrls"] = {};
  for (const slot of ["current", "target"] as PhotoSlot[]) {
    const Key = photos[slot];
    // The key is client-supplied, so never sign anything outside this user's folder.
    if (Key?.startsWith(`photos/${user}/`)) {
      urls[slot] = await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key }), { expiresIn: 3600 });
    }
  }
  return urls;
}

/** The AI call outlasts API Gateway's 30 s limit, so it runs on its own and the app polls. */
async function startCoach(job: CoachJob): Promise<void> {
  await lambda.send(
    new InvokeCommand({
      FunctionName: process.env.COACH_FUNCTION!,
      InvocationType: "Event",
      Payload: Buffer.from(JSON.stringify(job)),
    }),
  );
}

async function route(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<unknown> {
  const user = event.requestContext.authorizer.jwt.claims.sub as string;
  const body = () => {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString() : event.body;
    try {
      return JSON.parse(raw ?? "");
    } catch {
      throw new HttpError(400, "The request body is not valid JSON");
    }
  };
  const query = event.queryStringParameters ?? {};

  switch (`${event.requestContext.http.method} ${event.rawPath}`) {
    case "GET /day": {
      const date = dateSchema.parse(query.date);
      const items = await loadDayItems(user, date);
      return buildDay(date, items, await signPhotos(user, items));
    }
    case "PUT /items": {
      const item = itemSchema.parse(body());
      await putItem(user, item);
      return item;
    }
    case "DELETE /items": {
      await deleteItem(user, deletableKey.parse(query.key));
      return { ok: true };
    }
    case "POST /debrief": {
      const { date, answers } = debriefRequest.parse(body());
      const existing = await getItem(user, `DEBRIEF#${date}`);
      if (existing?.kind === "debrief" && jobState(existing) === "pending") return existing;
      const debrief: Item = {
        kind: "debrief",
        date,
        answers,
        status: "pending",
        requestedAt: new Date().toISOString(),
      };
      await putItem(user, debrief);
      await startCoach({ user, mode: "debrief", date, planDate: addDays(date, 1) });
      return debrief;
    }
    case "POST /plan": {
      const { date } = planRequest.parse(body());
      const existing = await getItem(user, `PLAN#${date}`);
      if (existing?.kind === "plan" && jobState(existing) !== "failed") return existing;
      const plan: Item = {
        kind: "plan",
        date,
        status: "pending",
        focus: "",
        quests: [],
        requestedAt: new Date().toISOString(),
      };
      await putItem(user, plan);
      await startCoach({ user, mode: "plan", date, planDate: date });
      return plan;
    }
    case "POST /photos": {
      const { slot } = photoRequest.parse(body());
      const key = `photos/${user}/${slot}-${Date.now()}.jpg`;
      const command = new PutObjectCommand({ Bucket, Key: key, ContentType: "image/jpeg" });
      return { key, url: await getSignedUrl(s3, command, { expiresIn: 300 }) };
    }
    case "POST /demo": {
      const { date } = planRequest.parse(body());
      const taken = new Set((await allItems(user)).map(itemKey));
      await writeMany(user, demoItems(date).filter((i) => !taken.has(itemKey(i))));
      return { ok: true };
    }
    case "DELETE /demo": {
      const demo = (await allItems(user)).filter(isDemo);
      const today = dateSchema.parse(query.date);
      const kept = demo.map((i) => withoutDemo(i, today)).filter((i) => i !== null);
      const keptKeys = new Set(kept.map(itemKey));
      await writeMany(user, kept, demo.map(itemKey).filter((k) => !keptKeys.has(k)));
      return { ok: true };
    }
    default:
      throw new HttpError(404, "No such route");
  }
}

export async function handler(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyStructuredResultV2> {
  try {
    return json(200, await route(event));
  } catch (error) {
    if (error instanceof HttpError) return json(error.status, { message: error.message });
    if (error instanceof z.ZodError) return json(400, { message: z.prettifyError(error) });
    // Log the failure, never the body: it holds health data.
    console.error(event.requestContext.http.method, event.rawPath, error);
    return json(500, { message: "Something went wrong on the server" });
  }
}
