import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { StorageService } from "../../src/storage/storage.service";

process.env.MINIO_ENDPOINT ??= "http://localhost:9000";
process.env.MINIO_ACCESS_KEY ??= "minio_dev_local";
process.env.MINIO_SECRET_KEY ??= "minio_dev_local_secret";
process.env.MINIO_BUCKET ??= "plantoes-credentials";

describe("StorageService (integração real contra MinIO local)", () => {
  let storage: StorageService;

  beforeAll(() => {
    storage = new StorageService();
  });

  it("grava e lê de volta o mesmo objeto, com o content-type correto", async () => {
    const key = `test/${randomUUID()}.pdf`;
    const body = Buffer.from("%PDF-1.4 conteúdo de teste");

    await storage.putObject(key, body, "application/pdf");
    const result = await storage.getObject(key);

    expect(result.buffer.equals(body)).toBe(true);
    expect(result.contentType).toBe("application/pdf");
  });
});
