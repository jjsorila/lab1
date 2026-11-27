import { createDatabase } from './database.js';
const database = process.env.DATABASE_URL ? decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1)) : process.env.DB_NAME;
if (!database || database === 'postgres') throw new Error('Set a dedicated DB_NAME or DATABASE_URL database.');
const admin = createDatabase(process.env, 'postgres');
try {
  await admin.getQueryInterface().createDatabase(database);
  console.log(`Created database ${database}.`);
} catch (error) {
  if (error.original?.code !== '42P04') throw error;
  console.log(`Database ${database} already exists.`);
} finally { await admin.close(); }
