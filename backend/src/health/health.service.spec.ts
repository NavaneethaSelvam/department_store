import { DataSource } from 'typeorm';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;
  let query: jest.Mock;

  beforeEach(() => {
    query = jest.fn();
    const dataSource = { query } as unknown as DataSource;
    service = new HealthService(dataSource);
  });

  it('should report connected when SELECT 1 succeeds', async () => {
    query.mockResolvedValue([{ '?column?': 1 }]);

    await expect(service.checkDatabase()).resolves.toBe('connected');
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('should report disconnected when the database query fails', async () => {
    query.mockRejectedValue(new Error('Database unavailable'));

    await expect(service.checkDatabase()).resolves.toBe('disconnected');
  });
});
