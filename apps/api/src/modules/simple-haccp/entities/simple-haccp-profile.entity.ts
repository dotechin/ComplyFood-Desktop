import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { SimpleHaccpAppliance } from '@complyfood/shared';

@Entity('simple_haccp_profiles')
export class SimpleHaccpProfileEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id', unique: true })
  orgId: string;

  @Column({ name: 'business_type', type: 'varchar' })
  businessType: string;

  @Column({ type: 'varchar' })
  asl: string;

  @Column({ name: 'responsible_person', type: 'varchar', nullable: true })
  responsiblePerson: string | null;

  @Column({ name: 'serves_pastries', type: 'boolean', default: true })
  servesPastries: boolean;

  @Column({ name: 'serves_kitchen_dishes', type: 'boolean', default: false })
  servesKitchenDishes: boolean;

  @Column({ type: 'jsonb', default: [] })
  appliances: SimpleHaccpAppliance[];

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'setup_completed_at', type: 'timestamptz', nullable: true })
  setupCompletedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
