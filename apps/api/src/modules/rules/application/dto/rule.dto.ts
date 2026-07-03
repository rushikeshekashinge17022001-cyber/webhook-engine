import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class RuleConditionDto {
  @IsString()
  @MinLength(1)
  field!: string;

  @IsString()
  @MinLength(1)
  operator!: string;

  /** Any JSON-serializable value — the operator decides how to compare it. */
  @IsDefined()
  value!: unknown;
}

export class RuleActionDto {
  @IsString()
  @MinLength(1)
  type!: string;

  @IsObject()
  config!: Record<string, unknown>;
}

export class CreateRuleDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  source!: string;

  @IsString()
  @MinLength(1)
  eventType!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RuleConditionDto)
  conditions!: RuleConditionDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RuleActionDto)
  actions!: RuleActionDto[];
}

export class UpdateRuleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RuleConditionDto)
  conditions?: RuleConditionDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RuleActionDto)
  actions?: RuleActionDto[];

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
