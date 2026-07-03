import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';
import { Tenant, TenantSchema } from './schemas/tenant.schema';
import { AuditModule } from '../audit/audit.module';

/**
 * @Global(): TenantsService is a transitive dependency of TenantGuard, which
 * is instantiated fresh per host module when referenced via
 * @UseGuards(TenantGuard) (see common.module.ts) — that fresh instance
 * needs TenantsService resolvable from whichever module declares the
 * controller, not just from CommonModule's own import edge. Making
 * TenantsService global sidesteps the per-module resolution entirely.
 */
@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Tenant.name, schema: TenantSchema }]),
    AuditModule,
  ],
  controllers: [TenantsController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
