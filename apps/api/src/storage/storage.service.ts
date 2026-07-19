import { Injectable } from "@nestjs/common";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} não configurada — falha fechada, sem fallback`);
  }
  return value;
}

/**
 * Wrapper fino sobre a API S3 do MinIO. Nunca exposto ao browser --
 * todo upload/download passa pela API (ver Approach 2 em
 * docs/superpowers/specs/2026-07-18-credencial-upload-design.md).
 */
@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.bucket = requireEnv("MINIO_BUCKET");
    this.client = new S3Client({
      endpoint: requireEnv("MINIO_ENDPOINT"),
      region: process.env.MINIO_REGION ?? "us-east-1",
      forcePathStyle: true,
      credentials: {
        accessKeyId: requireEnv("MINIO_ACCESS_KEY"),
        secretAccessKey: requireEnv("MINIO_SECRET_KEY"),
      },
    });
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async getObject(key: string): Promise<{ buffer: Buffer; contentType: string }> {
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const bytes = await response.Body!.transformToByteArray();
    return { buffer: Buffer.from(bytes), contentType: response.ContentType ?? "application/octet-stream" };
  }
}
