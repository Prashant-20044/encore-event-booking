import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const email=process.env.ENCORE_ADMIN_EMAIL?.trim().toLowerCase();const password=process.env.ENCORE_ADMIN_PASSWORD;
if(!email||!password||password.length<12){console.error('Set ENCORE_ADMIN_EMAIL and ENCORE_ADMIN_PASSWORD (at least 12 characters) before creating an admin.');process.exit(1)}
const dbPath=process.env.DB_PATH||'data/encore.sqlite';if(dbPath!==':memory:')mkdirSync(dirname(dbPath),{recursive:true});const db=new DatabaseSync(dbPath);
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user',created_at TEXT NOT NULL)`);
const salt=randomBytes(16).toString('hex');const hash=`${salt}:${scryptSync(password,salt,64).toString('hex')}`;const name=process.env.ENCORE_ADMIN_NAME||'Event host';const result=db.prepare("INSERT INTO users(name,email,password_hash,role,created_at) VALUES(?,?,?,'admin',?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,password_hash=excluded.password_hash,role='admin'").run(name,email,hash,new Date().toISOString());console.log(`Admin account ${email} is ready.`);db.close();
