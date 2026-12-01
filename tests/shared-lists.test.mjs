import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {prepareSharedLists} from '../shared-lists.mjs';

test('Ссылка выдаёт только поля списка, хранится в базе и истекает через семь дней',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const lists=prepareSharedLists(db);
    const token=lists.create([{name:' Яблоки ',quantity:'450 г',store:'Лента',checked:true,address:'Тестовая 1'}],1000);
    const expires=1000+7*86400000;
    assert.match(token,/^[a-zA-Z0-9_-]{32}$/);
    assert.deepEqual(prepareSharedLists(db).get(token,1001),{
      items:[{name:'Яблоки',quantity:'450 г',store:'Лента',checked:true}],expires,
    });
    assert.equal(lists.get('wrong',1001),null);
    assert.equal(lists.get(token,expires),null);
    assert.equal(lists.hasActive(expires),false);
    assert.throws(()=>lists.create([{name:'',quantity:'450 г',store:'Лента'}]),/Некорректная позиция/);
  }finally{db.close();}
});
