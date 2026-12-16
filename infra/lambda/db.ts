// One DynamoDB table. pk = USER#<cognito sub>, sk = see itemKey() in shared/logic.ts.
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { addDays, itemKey, UNREAD_WINDOW_DAYS, WEIGHT_WINDOW_DAYS } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const TableName = process.env.TABLE_NAME!;
const pk = (user: string) => `USER#${user}`;

function toItem(row: Record<string, unknown>): Item {
  const { pk: _pk, sk: _sk, ...item } = row;
  return item as Item;
}

async function queryRange(user: string, from: string, to: string): Promise<Item[]> {
  const items: Item[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const page = await client.send(
      new QueryCommand({
        TableName,
        KeyConditionExpression: "pk = :pk AND sk BETWEEN :from AND :to",
        ExpressionAttributeValues: { ":pk": pk(user), ":from": from, ":to": to },
        ExclusiveStartKey,
      }),
    );
    items.push(...(page.Items ?? []).map(toItem));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

export async function getItem(user: string, sk: string): Promise<Item | null> {
  const { Item: row } = await client.send(new GetCommand({ TableName, Key: { pk: pk(user), sk } }));
  return row ? toItem(row) : null;
}

export async function putItem(user: string, item: Item): Promise<void> {
  await client.send(new PutCommand({ TableName, Item: { ...item, pk: pk(user), sk: itemKey(item) } }));
}

export async function deleteItem(user: string, sk: string): Promise<void> {
  await client.send(new DeleteCommand({ TableName, Key: { pk: pk(user), sk } }));
}

export const allItems = (user: string) => queryRange(user, " ", "~");

/** Everything the given day needs, plus `foodDays` days of food history for the coach. */
export async function loadDayItems(user: string, date: string, foodDays = 1): Promise<Item[]> {
  const groups = await Promise.all([
    queryRange(user, "PROFILE", "PROFILE"),
    queryRange(user, "GOAL#", "GOAL#~"),
    queryRange(user, `FOOD#${addDays(date, 1 - foodDays)}`, `FOOD#${date}#~`),
    queryRange(user, `WEIGHT#${addDays(date, -WEIGHT_WINDOW_DAYS)}`, `WEIGHT#${date}`),
    queryRange(user, `PLAN#${date}`, `PLAN#${addDays(date, 1)}`),
    queryRange(user, `REFLECTION#${date}`, `REFLECTION#${date}`),
    queryRange(user, `DEBRIEF#${addDays(date, -UNREAD_WINDOW_DAYS)}`, `DEBRIEF#${date}`),
    ...["INSIGHT", "MISSION", "SECTION", "PERSON"].map((kind) => queryRange(user, `${kind}#`, `${kind}#~`)),
    queryRange(user, `TALK#${date}`, `TALK#${date}`),
    ...["WORLD", "MEMORY", "LEDGER"].map((key) => queryRange(user, key, key)),
    queryRange(user, `HEALTH#${addDays(date, -14)}`, `HEALTH#${date}`),
  ]);
  return groups.flat();
}

/** Batch put/delete, 25 at a time, retrying whatever DynamoDB hands back. */
export async function writeMany(user: string, puts: Item[], deleteKeys: string[] = []): Promise<void> {
  const requests = [
    ...puts.map((item) => ({ PutRequest: { Item: { ...item, pk: pk(user), sk: itemKey(item) } } })),
    ...deleteKeys.map((sk) => ({ DeleteRequest: { Key: { pk: pk(user), sk } } })),
  ];
  for (let i = 0; i < requests.length; i += 25) {
    let batch: typeof requests | undefined = requests.slice(i, i + 25);
    for (let attempt = 0; batch?.length; attempt++) {
      if (attempt === 5) throw new Error("DynamoDB kept rejecting part of a batch write");
      if (attempt) await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
      const result = await client.send(new BatchWriteCommand({ RequestItems: { [TableName]: batch } }));
      batch = result.UnprocessedItems?.[TableName] as typeof requests | undefined;
    }
  }
}
