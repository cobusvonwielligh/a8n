import express, { json } from 'express';
import { invoiceRouter } from './routes/invoices.routes';
import { customerRouter } from './routes/customers.routes';
import { errorHandler } from './middleware/error-handler';

export function createApp() {
  const app = express();
  app.use(json());
  app.use('/invoices', invoiceRouter);
  app.use('/customers', customerRouter);
  app.use(errorHandler);
  return app;
}
