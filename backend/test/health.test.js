import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';

test('health endpoint reports service status',async()=>{
 const {handler,db}=createApp({dbPath:':memory:',jwtSecret:'test',seed:false});
 let code=0,payload='';
 await handler({url:'/api/health',method:'GET',headers:{}},{writeHead(n){code=n},end(s){payload=String(s)}});
 assert.equal(code,200);assert.equal(JSON.parse(payload).status,'ok');
 db.close();
});

test('single page entry point is served from the frontend directory',async()=>{
 const {handler,db}=createApp({dbPath:':memory:',jwtSecret:'test',seed:false});
 let code=0,type='',payload='';
 await handler({url:'/',method:'GET',headers:{}},{writeHead(n,headers){code=n;type=headers['content-type']},end(s){payload=String(s)}});
 assert.equal(code,200);assert.match(type,/text\/html/);assert.match(payload,/Encore/);
 db.close();
});

