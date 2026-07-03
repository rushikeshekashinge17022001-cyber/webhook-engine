import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { TenantsService } from './tenants.service';

class CreateTenantDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  slug!: string;

  @IsOptional()
  @IsString()
  webhookSecret?: string;
}

/**
 * Deliberately ungated by TenantGuard: creating/listing tenants is an
 * operator action, not something a tenant does about itself. A real deploy
 * would put this behind an operator-only auth check; out of scope per the
 * brief ("full authentication... a login-as-user-X stub is fine").
 */
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post()
  create(@Body() dto: CreateTenantDto) {
    return this.tenantsService.create(dto);
  }

  @Get()
  findAll() {
    return this.tenantsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.tenantsService.findById(id);
  }
}
