import http from 'node:http';
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const scrypt = promisify(scryptCb);
const root = fileURLToPath(new URL('../frontend/', import.meta.url));
const json = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
const err = (res, code, message) => json(res, code, { error: message });
const isoNow = () => new Date().toISOString();

function tokenFor(user, secret) {
  const b64 = (v) => Buffer.from(v).toString('base64url');
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(JSON.stringify({ sub: user.id, role: user.role, name: user.name, exp: Math.floor(Date.now()/1000) + 86400 }));
  const body = `${header}.${payload}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
function readToken(value, secret) {
  if (!value?.startsWith('Bearer ')) return null;
  const parts = value.slice(7).split('.'); if (parts.length !== 3) return null;
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  let signature; try { signature = Buffer.from(parts[2], 'base64url'); } catch { return null; }
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
  try { const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString()); return claims.exp > Date.now()/1000 ? claims : null; } catch { return null; }
}
async function passwordHash(password, salt = randomBytes(16).toString('hex')) { return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`; }
async function passwordMatches(password, saved) { const [salt, hex] = (saved || ':').split(':'); const actual = await passwordHash(password, salt); const a = Buffer.from(actual.split(':')[1], 'hex'); const b = Buffer.from(hex || '', 'hex'); return a.length === b.length && timingSafeEqual(a,b); }

export function createApp({ dbPath = process.env.DB_PATH || 'data/encore.sqlite', jwtSecret = process.env.JWT_SECRET || 'change-this-development-secret', seed = true } = {}) {
  if (jwtSecret === 'change-this-development-secret' && process.env.NODE_ENV === 'production') throw new Error('Set JWT_SECRET in production');
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, venue TEXT NOT NULL, category TEXT NOT NULL, date_time TEXT NOT NULL, price REAL NOT NULL CHECK(price>=0), seats_available INTEGER NOT NULL CHECK(seats_available>=0), description TEXT NOT NULL DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), event_id INTEGER NOT NULL REFERENCES events(id), tickets INTEGER NOT NULL CHECK(tickets>=1), unit_price REAL NOT NULL, total_price REAL NOT NULL, booked_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed');
    CREATE INDEX IF NOT EXISTS idx_events_date ON events(date_time); CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);`);
  if (seed && db.prepare('SELECT count(*) n FROM events').get().n === 0) {
    const ins = db.prepare('INSERT INTO events(code,name,venue,category,date_time,price,seats_available,description,created_at) VALUES(?,?,?,?,?,?,?,?,?)');
    const day = (d,h) => { const x=new Date(); x.setDate(x.getDate()+d); x.setHours(h,0,0,0); return x.toISOString(); };
    ins.run('ECH-2026','Echoes After Dark','The Glasshouse · Mumbai','Concert',day(4,20),2499,120,'An intimate night of live sound, warm lights and late city energy.',isoNow());
    ins.run('NOVA-2026','Future Feelings','Warehouse 11 · Bengaluru','Music festival',day(10,17),3999,340,'Two stages, one open-air dance floor, and a lineup built for discovery.',isoNow());
    ins.run('SLOW-2026','The Art of Slowing Down','Rangmanch · Pune','Theatre',day(15,18),899,64,'A tender, funny new play about finding room to breathe.',isoNow());
    ins.run('FORM-2026','Good Form: A Design Meetup','Studio 9 · Delhi','Conference',day(21,10),1499,96,'A full day of talks and hands-on sessions with independent makers.',isoNow());
  }
  const handler = async (req,res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    let body = {};
    if (['POST','PUT','PATCH'].includes(req.method)) {
      try { let raw=''; for await (const chunk of req) raw += chunk; body = raw ? JSON.parse(raw) : {}; }
      catch { return err(res,400,'Request body must be valid JSON.'); }
    }
    const user = readToken(req.headers.authorization, jwtSecret);
    const requireAuth = () => { if (!user) { err(res,401,'Please sign in to continue.'); return false; } return true; };
    const requireAdmin = () => { if (!requireAuth()) return false; if (user.role !== 'admin') { err(res,403,'Admin access is required.'); return false; } return true; };
    const events = () => db.prepare("SELECT id,code,name,venue,category,date_time AS dateTime,price,seats_available AS seatsAvailable,description FROM events");
    try {
      if (path === '/api/health' && req.method==='GET') return json(res,200,{status:'ok'});
      if (path === '/api/auth/register' && req.method==='POST') {
        const {name,email,password} = body;
        if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email||'') || typeof password!=='string' || password.length<8) return err(res,400,'Enter your name, a valid email and a password of at least 8 characters.');
        try { const hashed=await passwordHash(password); const result=db.prepare('INSERT INTO users(name,email,password_hash,role,created_at) VALUES(?,?,?,\'user\',?)').run(name.trim(),email.trim().toLowerCase(),hashed,isoNow()); const u={id:Number(result.lastInsertRowid),name:name.trim(),email:email.trim().toLowerCase(),role:'user'}; return json(res,201,{user:u,token:tokenFor(u,jwtSecret)}); }
        catch (e) { if (e.code==='SQLITE_CONSTRAINT_UNIQUE') return err(res,409,'An account with that email already exists.'); throw e; }
      }
      if (path === '/api/auth/login' && req.method==='POST') {
        const u=db.prepare('SELECT * FROM users WHERE email=?').get((body.email||'').trim().toLowerCase());
        if (!u || !(await passwordMatches(body.password||'',u.password_hash))) return err(res,401,'Email or password is incorrect.');
        const safe={id:u.id,name:u.name,email:u.email,role:u.role}; return json(res,200,{user:safe,token:tokenFor(safe,jwtSecret)});
      }
      if (path === '/api/auth/me' && req.method==='GET') { if(!requireAuth())return; const u=db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(user.sub); return u?json(res,200,{user:u}):err(res,401,'Please sign in again.'); }
      if ((path === '/api/events' || path === '/api/events/search') && req.method==='GET') {
        const q=(url.searchParams.get('q')||'').trim(); const category=url.searchParams.get('category'); const max=url.searchParams.get('maxPrice'); const min=url.searchParams.get('minPrice');
        let sql="SELECT id,code,name,venue,category,date_time AS dateTime,price,seats_available AS seatsAvailable,description FROM events WHERE is_active=1 AND date_time>?"; const args=[isoNow()];
        const startDate=url.searchParams.get('startDate'); const endDate=url.searchParams.get('endDate');
        if(q){sql+=' AND (name LIKE ? OR venue LIKE ? OR category LIKE ?)';args.push(`%${q}%`,`%${q}%`,`%${q}%`)} if(category&&category!=='All'){sql+=' AND category=?';args.push(category)} if(min){sql+=' AND price>=?';args.push(Number(min))} if(max){sql+=' AND price<=?';args.push(Number(max))} if(startDate){sql+=' AND date_time>=?';args.push(new Date(`${startDate}T00:00:00`).toISOString())} if(endDate){sql+=' AND date_time<=?';args.push(new Date(`${endDate}T23:59:59`).toISOString())} sql+=' ORDER BY date_time'; return json(res,200,{events:db.prepare(sql).all(...args)});
      }
      if(path==='/api/bookings/me'&&req.method==='GET') {if(!requireAuth())return; const rows=db.prepare(`SELECT b.id,b.event_id AS eventId,b.tickets,b.unit_price AS unitPrice,b.total_price AS totalPrice,b.booked_at AS bookedAt,b.status,e.name AS eventName,e.venue,e.category,e.date_time AS dateTime FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.user_id=? ORDER BY b.booked_at DESC`).all(user.sub);return json(res,200,{bookings:rows});}
      let m=path.match(/^\/api\/events\/(\d+)\/book$/);
      if(m&&req.method==='POST'){if(!requireAuth())return;const tickets=body.tickets; if(!Number.isInteger(tickets)||tickets<1)return err(res,400,'Choose a whole number of at least 1 ticket.');db.exec('BEGIN IMMEDIATE');try{const event=db.prepare('SELECT * FROM events WHERE id=? AND is_active=1').get(m[1]);if(!event){db.exec('ROLLBACK');return err(res,404,'This event could not be found.')}if(event.date_time<=isoNow()){db.exec('ROLLBACK');return err(res,409,'Booking has closed because this event has started.')}if(event.seats_available<tickets){db.exec('ROLLBACK');return err(res,409,'There are not enough seats available.')}db.prepare('UPDATE events SET seats_available=seats_available-? WHERE id=?').run(tickets,event.id);const total=event.price*tickets;const bookedAt=isoNow();const b=db.prepare("INSERT INTO bookings(user_id,event_id,tickets,unit_price,total_price,booked_at,status) VALUES(?,?,?,?,?,?,'confirmed')").run(user.sub,event.id,tickets,event.price,total,bookedAt);db.exec('COMMIT');return json(res,201,{booking:{id:Number(b.lastInsertRowid),tickets,unitPrice:event.price,totalPrice:total,bookedAt,status:'confirmed'},event:{id:event.id,seatsAvailable:event.seats_available-tickets}})}catch(e){db.exec('ROLLBACK');throw e}}
      m=path.match(/^\/api\/bookings\/(\d+)\/cancel$/);
      if(m&&req.method==='POST'){if(!requireAuth())return;db.exec('BEGIN IMMEDIATE');try{const b=db.prepare('SELECT b.*,e.date_time FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.id=?').get(m[1]);if(!b){db.exec('ROLLBACK');return err(res,404,'Booking not found.')}if(b.user_id!==user.sub){db.exec('ROLLBACK');return err(res,403,'You can only cancel your own bookings.')}if(b.status==='cancelled'){db.exec('ROLLBACK');return err(res,409,'This booking has already been cancelled.')}if(b.date_time<=isoNow()){db.exec('ROLLBACK');return err(res,409,'Bookings can only be cancelled before the event starts.')}db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(b.id);db.prepare('UPDATE events SET seats_available=seats_available+? WHERE id=?').run(b.tickets,b.event_id);db.exec('COMMIT');return json(res,200,{booking:{id:b.id,status:'cancelled'},event:{seatsAvailable:db.prepare('SELECT seats_available n FROM events WHERE id=?').get(b.event_id).n}})}catch(e){db.exec('ROLLBACK');throw e}}
      m=path.match(/^\/api\/events\/(\d+)\/add-seats$/); if(m&&req.method==='POST'){if(!requireAdmin())return;const n=body.seats;if(!Number.isInteger(n)||n<1)return err(res,400,'Enter a whole number of seats greater than 0.');const r=db.prepare('UPDATE events SET seats_available=seats_available+? WHERE id=?').run(n,m[1]);if(!r.changes)return err(res,404,'Event not found.');return json(res,200,{seatsAvailable:db.prepare('SELECT seats_available n FROM events WHERE id=?').get(m[1]).n});}
      if(path==='/api/events'&&req.method==='POST'){if(!requireAdmin())return;const {code,name,venue,category,dateTime,price,seatsAvailable,description=''}=body;const parsedDate=new Date(dateTime);if(!code||!name||!venue||!category||!dateTime||!Number.isFinite(parsedDate.getTime())||!Number.isFinite(price)||price<0||!Number.isInteger(seatsAvailable)||seatsAvailable<0||parsedDate<=new Date())return err(res,400,'Complete all event fields with a future date, a valid price and a whole seat count.');try{const r=db.prepare('INSERT INTO events(code,name,venue,category,date_time,price,seats_available,description,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(code.trim(),name.trim(),venue.trim(),category.trim(),parsedDate.toISOString(),price,seatsAvailable,description,isoNow());return json(res,201,{id:Number(r.lastInsertRowid),code,name,venue,category,dateTime:parsedDate.toISOString(),price,seatsAvailable,description})}catch(e){if(e.errcode===2067)return err(res,409,'That event code is already in use.');throw e}}
      m=path.match(/^\/api\/events\/(\d+)$/);
      if(m&&req.method==='PUT'){if(!requireAdmin())return;const old=db.prepare('SELECT * FROM events WHERE id=? AND is_active=1').get(m[1]);if(!old)return err(res,404,'Event not found.');const e={code:body.code??old.code,name:body.name??old.name,venue:body.venue??old.venue,category:body.category??old.category,dateTime:body.dateTime??old.date_time,price:body.price??old.price,seatsAvailable:body.seatsAvailable??old.seats_available,description:body.description??old.description};const date=new Date(e.dateTime);if(!e.code||!e.name||!e.venue||!e.category||!Number.isFinite(date.getTime())||!Number.isFinite(e.price)||e.price<0||!Number.isInteger(e.seatsAvailable)||e.seatsAvailable<0)return err(res,400,'Event details are invalid.');try{db.prepare('UPDATE events SET code=?,name=?,venue=?,category=?,date_time=?,price=?,seats_available=?,description=? WHERE id=?').run(e.code,e.name,e.venue,e.category,date.toISOString(),e.price,e.seatsAvailable,e.description,m[1]);return json(res,200,{id:Number(m[1]),...e,dateTime:date.toISOString()})}catch(ex){if(ex.errcode===2067)return err(res,409,'That event code is already in use.');throw ex}}
      if(m&&req.method==='DELETE'){if(!requireAdmin())return;const result=db.prepare('UPDATE events SET is_active=0 WHERE id=? AND is_active=1').run(m[1]);return result.changes?json(res,200,{message:'Event deleted.'}):err(res,404,'Event not found.');}
      if(path.startsWith('/api/'))return err(res,404,'This API route does not exist.');
      const file=path==='/'?'index.html':normalize(decodeURIComponent(path)).replace(/^([/\\]|\.\.(?:[/\\]|$))+/,''); const full=join(root,file);if(!full.startsWith(root))return err(res,403,'Forbidden.');
      try {const content=await readFile(full);const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};res.writeHead(200,{'content-type':types[extname(full)]||'application/octet-stream'});res.end(content)}catch{return err(res,404,'File not found.')}
    } catch (e) { console.error(e); return err(res,500,'Something went wrong. Please try again.'); }
  };
  const server = http.createServer(handler);
  return { server, db, handler };
}
