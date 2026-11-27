import { Sequelize } from 'sequelize';
export function createDatabase(env = process.env, database = env.DB_NAME) {
  const options = {
    dialect: 'postgres', logging: false,
    pool: { max: Number(env.DB_POOL_MAX || 10), min: Number(env.DB_POOL_MIN || 2), acquire: Number(env.DB_POOL_ACQUIRE || 30000), idle: Number(env.DB_POOL_IDLE || 10000) }
  };
  // DATABASE_URL takes precedence; use discrete fields when it is omitted.
  if (env.DATABASE_URL) {
    const url = new URL(env.DATABASE_URL);
    if (database && database !== env.DB_NAME) url.pathname = `/${database}`;
    return new Sequelize(url.toString(), options);
  }
  return new Sequelize(database, env.DB_USER, env.DB_PASSWORD, { ...options, host: env.DB_HOST || 'localhost', port: Number(env.DB_PORT || 5432) });
}
