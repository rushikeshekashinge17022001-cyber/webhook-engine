import { ConfigService } from '@nestjs/config';
import { MongooseModuleOptions } from '@nestjs/mongoose';
import { AppConfig } from '../config/configuration';

export function mongooseConfigFactory(
  configService: ConfigService,
): MongooseModuleOptions {
  const app = configService.get<AppConfig>('app');
  return {
    uri: app?.mongodbUri,
  };
}
