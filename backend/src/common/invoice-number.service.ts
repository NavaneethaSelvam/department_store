import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

@Injectable()
export class InvoiceNumberService {
  /**
   * Allocates the next sequential invoice number inside an active DB transaction
   * using row-level locking (FOR UPDATE) on store_settings to guarantee uniqueness.
   */
  async allocateNextInvoiceNumber(manager: EntityManager): Promise<string> {
    await manager.query(
      `INSERT INTO store_settings (
         id, store_name, store_tagline, store_address, store_state, store_state_code,
         store_phone, store_email, gstin, invoice_prefix, next_invoice_number
       ) VALUES (
         'DEFAULT', 'Durozen Departmental Store', 'Quality Groceries & Household Needs',
         'N. Pudhupatti, Trichy Highways, Namakkal - 637020', 'Tamil Nadu', '33',
         '9876543210', 'store@durozen.com', '33AABCU9603R1ZM', 'INV', 1001
       ) ON CONFLICT (id) DO NOTHING`,
    );

    const rows = await manager.query(
      `SELECT invoice_prefix, next_invoice_number FROM store_settings WHERE id = 'DEFAULT' FOR UPDATE`,
    );
    const prefix = String(rows[0]?.invoice_prefix || 'INV').trim();
    const seq = Number(rows[0]?.next_invoice_number ?? 1001);

    await manager.query(
      `UPDATE store_settings SET next_invoice_number = $1, updated_at = now() WHERE id = 'DEFAULT'`,
      [seq + 1],
    );

    return `${prefix}-${String(seq).padStart(5, '0')}`;
  }
}
