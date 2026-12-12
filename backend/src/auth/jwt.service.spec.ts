import { ConfigService } from '@nestjs/config';
import { JwtTokenService } from './jwt.service';

describe('JwtTokenService configuration', () => {
  it('fails startup validation when the secret is missing or weak', () => {
    expect(() => new JwtTokenService(new ConfigService({})).onModuleInit()).toThrow(
      'JWT_SECRET must be configured',
    );
    expect(() => new JwtTokenService(new ConfigService({ JWT_SECRET: 'too-short' })).onModuleInit()).toThrow(
      'JWT_SECRET must be configured',
    );
  });

  it('accepts a strong environment-provided secret and signs/verifies tokens', () => {
    const service = new JwtTokenService(new ConfigService({ JWT_SECRET: 'a'.repeat(64), JWT_EXPIRES_IN_SECONDS: '300' }));
    expect(() => service.onModuleInit()).not.toThrow();
    const token = service.sign({ sub: 'USR-001', email: 'admin@example.com', roleId: 'SUPER_ADMIN', permissions: [] });
    expect(service.verify(token)).toMatchObject({ sub: 'USR-001', roleId: 'SUPER_ADMIN' });
  });
});
