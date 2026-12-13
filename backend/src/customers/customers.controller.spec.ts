import { validate } from 'class-validator';
import { CustomerStatusDto } from './dto/customer-status.dto';

describe('CustomersController status validation', () => {
  it('marks invalid status as a validation error', async () => {
    const dto = Object.assign(new CustomerStatusDto(), { status: 'INVALID' });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'status')).toBe(true);
  });
});
