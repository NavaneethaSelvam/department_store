import { ConflictException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';

@Injectable()
export class IdempotencyService {
  hashPayload(payload: unknown): string {
    return createHash('sha256').update(JSON.stringify(payload ?? {})).digest('hex');
  }

  async findExisting<T>(
    manager: EntityManager,
    scope: string,
    idempotencyKey: string,
    payloadHash?: string,
  ): Promise<T | null> {
    const rows = await manager.query(
      'SELECT request_hash, response_data FROM idempotency_records WHERE scope = $1 AND idempotency_key = $2 LIMIT 1',
      [scope, idempotencyKey],
    );
    if (!rows[0]) return null;
    if (payloadHash && rows[0].request_hash && rows[0].request_hash !== payloadHash) {
      throw new ConflictException(
        `Idempotency key "${idempotencyKey}" was already used with a different request payload`,
      );
    }
    return rows[0].response_data as T;
  }

  async record(
    manager: EntityManager,
    scope: string,
    idempotencyKey: string,
    payloadHash: string,
    responseData: unknown,
  ): Promise<void> {
    const id = `IDEM-${randomUUID()}`;
    await manager.query(
      `INSERT INTO idempotency_records (id, scope, idempotency_key, request_hash, response_data)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [id, scope, idempotencyKey, payloadHash, JSON.stringify(responseData)],
    );
  }
}
