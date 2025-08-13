import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";

const region = process.env.AWS_REGION!;
export const usersTable = process.env.DDB_USERS_TABLE!;
export const photosTable = process.env.DDB_PHOTOS_TABLE!;

const raw = new DynamoDBClient({ region });
export const ddb = DynamoDBDocumentClient.from(raw, {
  marshallOptions: { removeUndefinedValues: true },
});

export async function ddbCreateUser(user: {
  email: string;
  userId: string;
  passwordHash: string;
  createdAt: string;
}) {
  await ddb.send(
    new PutCommand({
      TableName: usersTable,
      Item: user,
      ConditionExpression: "attribute_not_exists(email)",
    })
  );
}

export async function ddbGetUser(email: string) {
  const res = await ddb.send(
    new GetCommand({ TableName: usersTable, Key: { email } })
  );
  return res.Item as
    | { email: string; userId: string; passwordHash: string; createdAt: string }
    | undefined;
}

export async function ddbPutPhoto(item: {
  userId: string;
  createdAt: string; // ISO
  id: string;
  s3Key: string;
  labels?: string[];
  captions?: string[];
}) {
  await ddb.send(
    new PutCommand({
      TableName: photosTable,
      Item: item,
    })
  );
}

export async function ddbListPhotos(userId: string, limit = 50) {
  const res = await ddb.send(
    new QueryCommand({
      TableName: photosTable,
      KeyConditionExpression: "userId = :u",
      ExpressionAttributeValues: { ":u": userId },
      ScanIndexForward: false, // newest first
      Limit: limit,
    })
  );
  return (res.Items || []) as Array<{
    userId: string;
    createdAt: string;
    id: string;
    s3Key: string;
    labels?: string[];
    captions?: string[];
  }>;
}
