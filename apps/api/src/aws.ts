import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import {
  RekognitionClient,
  DetectLabelsCommand,
} from "@aws-sdk/client-rekognition";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const s3 = new S3Client({ region: process.env.AWS_REGION });
export const rekognition = new RekognitionClient({
  region: process.env.AWS_REGION,
});

export async function uploadToS3(params: {
  bucket: string;
  key: string;
  body: Buffer;
  contentType: string;
}) {
  const cmd = new PutObjectCommand({
    Bucket: params.bucket,
    Key: params.key,
    Body: params.body,
    ContentType: params.contentType,
  });
  await s3.send(cmd);
  return { key: params.key };
}

export async function presignGetUrl(
  bucket: string,
  key: string,
  expiresInSec = 3600
) {
  const getCmd = new GetObjectCommand({ Bucket: bucket, Key: key });
  return await getSignedUrl(s3, getCmd, { expiresIn: expiresInSec });
}

export async function detectLabelsFromS3(bucket: string, key: string) {
  const cmd = new DetectLabelsCommand({
    Image: { S3Object: { Bucket: bucket, Name: key } },
    MaxLabels: 10,
    MinConfidence: 70,
  });
  const res = await rekognition.send(cmd);
  return res.Labels ?? [];
}
