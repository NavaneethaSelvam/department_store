import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { JwtPayload } from './auth.types';

function encode(value: string): string { return Buffer.from(value).toString('base64url'); }
function decode(value: string): string { return Buffer.from(value, 'base64url').toString('utf8'); }

@Injectable()
export class JwtTokenService {
  private readonly secret: string;
  private readonly expiresInSeconds: number;

  constructor(config: ConfigService) {
    this.secret = config.get<string>('JWT_SECRET')?.trim() ?? '';
    this.expiresInSeconds = Number(config.get<string>('JWT_EXPIRES_IN_SECONDS') ?? 28800);
  }

  onModuleInit(): void {
    this.assertConfiguration();
  }

  sign(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
    this.assertConfiguration();
    const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = encode(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + this.expiresInSeconds }));
    return `${header}.${body}.${this.signature(`${header}.${body}`)}`;
  }

  verify(token: string): JwtPayload {
    try {
      this.assertConfiguration();
    } catch {
      throw new UnauthorizedException('Authentication is not configured');
    }
    const [header, body, signature] = token.split('.');
    if (!header || !body || !signature) throw new UnauthorizedException('Invalid access token');
    let parsedHeader: { alg?: string; typ?: string };
    let payload: JwtPayload;
    try {
      parsedHeader = JSON.parse(decode(header)) as { alg?: string; typ?: string };
      payload = JSON.parse(decode(body)) as JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
    if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') throw new UnauthorizedException('Invalid access token');
    const expected = this.signature(`${header}.${body}`);
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
      throw new UnauthorizedException('Invalid access token');
    }
    if (!payload.sub || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new UnauthorizedException('Access token expired');
    return payload;
  }

  private signature(value: string): string { return createHmac('sha256', this.secret).update(value).digest('base64url'); }

  private assertConfiguration(): void {
    if (this.secret.length < 32) throw new Error('JWT_SECRET must be configured with at least 32 characters');
    if (!Number.isInteger(this.expiresInSeconds) || this.expiresInSeconds <= 0) throw new Error('JWT_EXPIRES_IN_SECONDS must be a positive integer');
  }
}
