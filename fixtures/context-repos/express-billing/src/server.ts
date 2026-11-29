import { createApp } from './app';
import { logger } from '@/lib/logger';

const app = createApp();
app.listen(8080, () => logger.info('listening'));
