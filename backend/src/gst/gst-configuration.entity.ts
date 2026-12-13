import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'gst_configuration' })
export class GstConfigurationEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 15 })
  gstin!: string;

  @Column({ name: 'legal_name', type: 'varchar', length: 160 })
  legalName!: string;

  @Column({ name: 'state_name', type: 'varchar', length: 80 })
  stateName!: string;

  @Column({ name: 'state_code', type: 'varchar', length: 4 })
  stateCode!: string;

  @Column({ name: 'is_composition_scheme', type: 'boolean', default: false })
  isCompositionScheme!: boolean;

  @Column({ name: 'default_tax_inclusive', type: 'boolean', default: true })
  defaultTaxInclusive!: boolean;

  @Column({ name: 'supported_rates', type: 'jsonb', default: () => "'[0,5,12,18,28]'::jsonb" })
  supportedRates!: number[];

  @Column({ name: 'rounding_mode', type: 'varchar', length: 20, default: 'NEAREST_RUPEE' })
  roundingMode!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
