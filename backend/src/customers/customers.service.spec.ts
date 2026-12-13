import { BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CustomersService } from './customers.service';

describe('CustomersService customer updates', () => {
  const row = {
    id: 'CUS-1', name: 'A Customer', mobile: '9876543210', customer_type: 'B2C', email: 'a@example.com',
    address: 'Address', gstin: '33AABCR5512H1Z1', credit_enabled: true, credit_limit: '500',
    outstanding_balance: '0', status: 'ACTIVE', created_at: '2026-01-01T00:00:00.000Z',
  };

  function setup() {
    const query = jest.fn()
      .mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ ...row, email: null, address: null, gstin: null, credit_enabled: true, credit_limit: '500' }]);
    return { service: new CustomersService({ query } as unknown as DataSource), query };
  }

  it('preserves credit fields when creditEnabled is omitted and clears nullable fields explicitly', async () => {
    const { service, query } = setup();
    await service.update('CUS-1', { email: null, address: null, gstin: null, creditLimit: 999 });
    const updateCall = query.mock.calls[1];
    const updateSql = String(updateCall[0]).split(' RETURNING')[0];
    expect(updateSql).not.toContain('credit_enabled');
    expect(updateSql).not.toContain('credit_limit');
    expect(updateCall[1]).toEqual(['CUS-1', null, null, null]);
  });

  it('sets credit limit to zero when credit is explicitly disabled', async () => {
    const { service, query } = setup();
    await service.update('CUS-1', { creditEnabled: false });
    expect(query.mock.calls[1][1]).toEqual(['CUS-1', false, 0]);
  });

  it('updates credit enabled and a supplied new credit limit', async () => {
    const { service, query } = setup();
    await service.update('CUS-1', { creditEnabled: true, creditLimit: 750 });
    const updateCall = query.mock.calls[1];
    expect(String(updateCall[0]).split(' RETURNING')[0]).toContain('credit_enabled');
    expect(String(updateCall[0]).split(' RETURNING')[0]).toContain('credit_limit');
    expect(updateCall[1]).toEqual(['CUS-1', true, 750]);
  });

  it('preserves the existing credit limit when credit is enabled without a new limit', async () => {
    const { service, query } = setup();
    await service.update('CUS-1', { creditEnabled: true });
    const updateCall = query.mock.calls[1];
    expect(String(updateCall[0]).split(' RETURNING')[0]).toContain('credit_enabled');
    expect(String(updateCall[0]).split(' RETURNING')[0]).not.toContain('credit_limit');
    expect(updateCall[1]).toEqual(['CUS-1', true]);
  });

  it('detects duplicate mobile numbers after removing spaces and punctuation', async () => {
    const query = jest.fn().mockResolvedValueOnce([{ id: 'CUS-1' }]);
    const service = new CustomersService({ query } as unknown as DataSource);
    await expect(service.create({ name: 'Duplicate', mobile: '987-654-3210' })).rejects.toBeInstanceOf(ConflictException);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('mobile_normalized'), ['9876543210', null]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('converts a database unique violation into a conflict response', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce({ code: '23505' });
    const service = new CustomersService({ query } as unknown as DataSource);
    await expect(service.create({ name: 'Duplicate', mobile: '9876543210' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('preserves nullable fields when they are omitted', async () => {
    const { service, query } = setup();
    await service.update('CUS-1', { name: 'Updated Customer' });
    const updateSql = String(query.mock.calls[1][0]).split(' RETURNING')[0];
    expect(updateSql).not.toContain('email');
    expect(updateSql).not.toContain('address');
    expect(updateSql).not.toContain('gstin');
    expect(query.mock.calls[1][1]).toEqual(['CUS-1', 'Updated Customer']);
  });

  it('rejects negative credit limits', async () => {
    const { service } = setup();
    await expect(service.update('CUS-1', { creditEnabled: true, creditLimit: -1 })).rejects.toBeInstanceOf(BadRequestException);
  });
});
