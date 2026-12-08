import { createLogger, startHttpServer } from '@ismou-workspace/server-kit';
import { openPassDatabase } from './database/pass-database';
import { createPassApp } from './pass.app';
import { loadPassConfig } from './pass.config';

const logger = createLogger({ name: 'pass-api' });
const config = loadPassConfig();
const { database, close } = openPassDatabase(config);
const pass = createPassApp({ database, config, logger });
startHttpServer({
  app: pass.app,
  port: config.port,
  name: 'pass-api',
  logger,
  onClosing: pass.stop,
  onShutdown: close,
});
pass.start();
