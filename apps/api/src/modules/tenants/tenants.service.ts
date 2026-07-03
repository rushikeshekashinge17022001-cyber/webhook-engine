import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Tenant, TenantDocument } from './schemas/tenant.schema';
import { AuditService } from '../audit/audit.service';

export interface CreateTenantInput {
  name: string;
  slug: string;
  webhookSecret?: string;
}

@Injectable()
export class TenantsService {
  constructor(
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<TenantDocument>,
    private readonly auditService: AuditService,
  ) {}

  async create(input: CreateTenantInput): Promise<TenantDocument> {
    const existing = await this.tenantModel
      .findOne({ slug: input.slug })
      .exec();
    if (existing) {
      throw new ConflictException(`Tenant slug "${input.slug}" already in use`);
    }
    const tenant = await this.tenantModel.create(input);

    await this.auditService.record({
      tenantId: tenant.id,
      action: 'tenant.created',
      entityType: 'Tenant',
      entityId: tenant.id,
      actor: 'operator',
      metadata: { name: tenant.name, slug: tenant.slug },
    });

    return tenant;
  }

  async findAll(): Promise<TenantDocument[]> {
    return this.tenantModel.find().exec();
  }

  async findById(id: string): Promise<TenantDocument> {
    const tenant = Types.ObjectId.isValid(id)
      ? await this.tenantModel.findById(id).exec()
      : null;
    if (!tenant) {
      throw new NotFoundException(`Tenant ${id} not found`);
    }
    return tenant;
  }

  /** Used by TenantGuard. Returns null (rather than throwing) for unknown/inactive/malformed ids so the guard controls the response shape. */
  async findActiveById(id: string): Promise<TenantDocument | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    const tenant = await this.tenantModel.findById(id).exec();
    return tenant?.active ? tenant : null;
  }
}
