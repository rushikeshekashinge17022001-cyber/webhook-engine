import { Controller, Get, UseGuards } from '@nestjs/common';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { AuditService } from './audit.service';

/** Read-only: every mutating action across modules, for the tenant dashboard's audit tab. */
@Controller('audit-log')
@UseGuards(TenantGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  findAll() {
    return this.auditService.findMany();
  }
}
