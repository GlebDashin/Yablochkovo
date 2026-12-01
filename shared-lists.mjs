import {randomBytes} from 'node:crypto';

const lifetime=7*24*60*60*1000;
const tokenPattern=/^[a-zA-Z0-9_-]{32}$/;

export function prepareSharedLists(db){
  db.exec('CREATE TABLE IF NOT EXISTS shared_shopping_lists(token TEXT PRIMARY KEY, expires INTEGER NOT NULL, payload TEXT NOT NULL)');
  const insert=db.prepare('INSERT INTO shared_shopping_lists VALUES (?, ?, ?)');
  const select=db.prepare('SELECT payload, expires FROM shared_shopping_lists WHERE token = ? AND expires > ?');
  const prune=db.prepare('DELETE FROM shared_shopping_lists WHERE expires <= ?');
  const active=db.prepare('SELECT 1 FROM shared_shopping_lists WHERE expires > ? LIMIT 1');
  return {
    create(items,now=Date.now()){
      if(!Array.isArray(items) || !items.length || items.length>100) throw Error('В списке должно быть от 1 до 100 продуктов.');
      const clean=items.map(line=>{
        const {name,store,quantity,checked}=line??{};
        if(typeof name!=='string' || !name.trim() || name.length>300 || typeof store!=='string' || store.length>100 ||
          typeof quantity!=='string' || !quantity.trim() || quantity.length>100) throw Error('Некорректная позиция списка покупок.');
        return {name:name.trim(),store:store.trim(),quantity:quantity.trim(),checked:checked===true};
      });
      prune.run(now);
      const token=randomBytes(24).toString('base64url'),expires=now+lifetime;
      insert.run(token,expires,JSON.stringify(clean));
      return token;
    },
    get(token,now=Date.now()){
      if(!tokenPattern.test(token)) return null;
      const row=select.get(token,now);
      return row?{items:JSON.parse(row.payload),expires:row.expires}:null;
    },
    hasActive(now=Date.now()){prune.run(now);return Boolean(active.get(now));},
  };
}
