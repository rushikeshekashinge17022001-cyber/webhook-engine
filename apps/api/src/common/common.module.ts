import { Global, Module } from '@nestjs/common';
import { TenantsModule } from '../modules/tenants/tenants.module';
import { TenantGuard } from './guards/tenant.guard';

/**
 * @Global(): TenantGuard is used via @UseGuards(TenantGuard) in four
 * feature modules (ingestion, rules, jobs, actions). Guard classes
 * referenced by decorator are resolved by Nest against the *host
 * controller's own module* — a plain (non-global) module's exports are not
 * reliably reachable from that lookup across separate import edges, which
 * surfaces as "Nest can't resolve dependencies of TenantGuard: TenantsService
 * not available" even though CommonModule correctly imports TenantsModule.
 * Marking this module global makes TenantGuard resolvable everywhere
 * without that ambiguity. It's still imported explicitly where used, for
 * readability — @Global() only changes what Nest can resolve, not what a
 * reader needs to see.
 */
@Global()
@Module({
  imports: [TenantsModule],
  providers: [TenantGuard],
  exports: [TenantGuard],
})
export class CommonModule {}
