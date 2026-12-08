import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

function resolveDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const {
    DATABASE_USER,
    DATABASE_PASSWORD,
    DATABASE_HOST,
    DATABASE_NAME,
    DATABASE_PORT,
  } = process.env;

  if (!DATABASE_USER || !DATABASE_PASSWORD || !DATABASE_HOST || !DATABASE_NAME) {
    throw new Error('DATABASE_URL or DATABASE_* environment variables are required for Prisma');
  }

  const user = encodeURIComponent(DATABASE_USER);
  const password = encodeURIComponent(DATABASE_PASSWORD);
  const host = DATABASE_HOST;
  const port = DATABASE_PORT || '5432';
  const database = encodeURIComponent(DATABASE_NAME);

  return `postgresql://${user}:${password}@${host}:${port}/${database}`;
}

let client: PrismaClient | null = null;

function getPrisma(): PrismaClient {
  if (!client) {
    const adapter = new PrismaPg({ connectionString: resolveDatabaseUrl() });
    client = new PrismaClient({ adapter });
  }
  return client;
}

// Lazily instantiated on first access so importing a repository module in a
// DI-based unit test does not require DATABASE_URL unless Prisma is actually used.
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const instance = getPrisma();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
  has(_target, prop) {
    return Reflect.has(getPrisma(), prop);
  },
  ownKeys() {
    return Reflect.ownKeys(getPrisma());
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(getPrisma(), prop);
  },
  getPrototypeOf() {
    return Object.getPrototypeOf(getPrisma());
  },
});

export default prisma;
