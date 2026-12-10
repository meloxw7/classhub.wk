import { config } from 'dotenv';

config({ quiet: true });
process.env.JWT_SECRET ||= 'segredo-local-exclusivo-da-suite';
