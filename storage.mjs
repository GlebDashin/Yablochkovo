import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const dataDir=new URL('./data/',import.meta.url);
mkdirSync(dataDir,{recursive:true});
export const db=new DatabaseSync(process.env.CATALOG_DB??fileURLToPath(new URL('catalog.sqlite',dataDir)));
db.exec('PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL;');
db.exec(readFileSync(new URL('./drizzle/0000_catalog.sql',import.meta.url),'utf8'));
export const DB={prepare(sql){
  const stmt=db.prepare(sql);
  return {bind(...values){return {first:()=>stmt.get(...values),run:()=>stmt.run(...values)};}};
}};
