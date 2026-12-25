import {categories,createProfile,dateOf,validDate} from '../money.js';
import {schema,seeds} from './schema.js';

const defaults = [['Savings account','savings'],['Cash','cash'],['Credit card','card']];
const main='INR';
const live='deleted_at IS NULL';

export function prepareProfile(profile,uuid) {
  if(!profile.name || !Array.isArray(profile.limits) || profile.limits.length!==categories.length ||
      !Array.isArray(profile.entries) || !Array.isArray(profile.bills)) throw Error('Invalid local ledger');
  const currency=profile.currency??main;
  return {
    ...profile,currency,
    entries:profile.entries.map(e=>{
      if(!validDate(e.date) || !Number.isInteger(e.time)) throw Error('Invalid entry date or time');
      const date=dateOf(e.date);
      date.setHours(0,e.time,0,0);
      return {...e,id:uuid(),currency:e.currency??currency,source:e.source??'typed',
        timestamp:e.timestamp??e.createdAt??date.getTime()};
    }),
    bills:profile.bills.map(b=>({...b,id:uuid(),currency:b.currency??currency})),
    goal:profile.goal?{...profile.goal,currency,moves:profile.goal.moves.map(m=>({...m,currency}))}:null,
  };
}

function changedRows(before,after) {
  const previous=new Map(before.map(r=>[r.id,r]));
  const changed=[];
  for(const item of after){
    if(item!==previous.get(item.id))changed.push([item,previous.has(item.id)]);
    previous.delete(item.id);
  }
  return {changed,removed:[...previous.keys()]};
}

// The repository owns its connection. Serialize reads, migrations and writes, including retries.
export function createRepository(db,uuid) {
  let queue=Promise.resolve();
  let snapshot;
  function transact(task) {
    const operation=queue.then(async()=>{
      await db.execAsync('BEGIN IMMEDIATE');
      try{
        const value=await task();
        await db.execAsync('COMMIT');
        return value;
      }catch(error){
        await db.execAsync('ROLLBACK');
        throw error;
      }
    });
    queue=operation.catch(()=>{});
    return operation;
  }
  async function insert(table,values){
    const id=values.id??uuid();
    const data={...values,id};
    const fields=Object.keys(data);
    await db.runAsync(`INSERT INTO ${table} (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`,Object.values(data));
    return id;
  }
  async function patch(table,id,values){
    const sets=Object.keys(values).map(name=>name+'=?');
    const result=await db.runAsync(`UPDATE ${table} SET ${sets.join(',')}, updated_at=MAX(updated_at+1,?),dirty=1 WHERE id=? AND ${live}`,
      [...Object.values(values),Date.now(),id]);
    if(!result.changes) throw Error('Record was removed. Reload before editing.');
  }
  async function setActive(active) {
    await db.runAsync(`INSERT INTO app_meta(id,key,value) VALUES (?,'active',?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=MAX(updated_at+1,?),dirty=1`,[uuid(),active??null,Date.now()]);
  }
  async function createLedger(key,p){
    const ledger_id=await insert('ledgers',{local_key:key,name:p.name,main_currency:p.currency,demo:Number(!!p.demo),dismissed:p.dismissed??null});
    const accounts=new Map(defaults);
    for(const e of p.entries)if(e.account&&!accounts.has(e.account))accounts.set(e.account,'bank');
    for(const [name,type] of accounts)await insert('accounts',{ledger_id,name,type,currency:p.currency,opening_minor:type==='savings'?p.opening:0});
    const names=new Set([...seeds,...categories,'Income',...p.entries.map(e=>e.category).filter(Boolean)]);
    for(const name of names){
      await insert('categories',{ledger_id,name,type:['Salary','Freelance','Income'].includes(name)?'income':'expense'});
    }
    return ledger_id;
  }
  async function nameMap(table,ledger){
    const rows=await db.getAllAsync(`SELECT id,name FROM ${table} WHERE ledger_id=? AND ${live}`,[ledger]);
    return new Map(rows.map(r=>[r.name,r.id]));
  }
  async function saveProfile(key,p,old){
    const ledger_id=old?(await db.getFirstAsync('SELECT id FROM ledgers WHERE local_key=? AND deleted_at IS NULL',[key])).id:await createLedger(key,p);
    if(old && old.dismissed!==p.dismissed)await patch('ledgers',ledger_id,{dismissed:p.dismissed??null});
    const currency=p.currency;
    const entries=changedRows(old?.entries??[],p.entries);
    const types=entries.changed.length||p.limits!==old?.limits?await nameMap('categories',ledger_id):null;
    const accounts=entries.changed.length?await nameMap('accounts',ledger_id):null;
    for(const id of entries.removed)await patch('entries',id,{deleted_at:Date.now()});
    for(const [e,existing] of entries.changed){
      if(!validDate(e.date)||!Number.isSafeInteger(e.amount)||!Number.isSafeInteger(e.timestamp)) throw Error('Invalid entry');
      const values={
        type:e.category==='Income'?'income':'expense',amount_minor:e.amount,currency:e.currency,
        fx_rate_to_main:e.fxRate??'1',amount_main_minor:e.mainAmount??e.amount,main_currency:currency,
        date:e.date,time:e.timestamp,local_minute:e.time,account_id:accounts.get(e.account)??null,
        category_id:types.get(e.category)??null,note:e.note??'',source:e.source,
      };
      if(existing)await patch('entries',e.id,values);
      else await insert('entries',{id:e.id,ledger_id,...values,created_at:e.createdAt??e.timestamp});
    }
    if(p.limits!==old?.limits){
      for(const [i,name] of categories.entries()){
        const category_id=types.get(name);
        if(!category_id||old?.limits[i]===p.limits[i])continue;
        const prior=await db.getFirstAsync(`SELECT id FROM budgets WHERE ledger_id=? AND category_id=? AND period='monthly' AND ${live}`,[ledger_id,category_id]);
        if(prior)await patch('budgets',prior.id,{limit_minor:p.limits[i]});
        else await insert('budgets',{ledger_id,category_id,limit_minor:p.limits[i],currency,period:'monthly'});
      }
    }
    const bills=changedRows(old?.bills??[],p.bills);
    for(const id of bills.removed)await patch('recurring_rules',id,{deleted_at:Date.now()});
    for(const [b,existing] of bills.changed){
      const values={name:b.name,date:b.date,type:b.income?'income':'expense',currency:b.currency,amount_minor:b.amount};
      if(existing)await patch('recurring_rules',b.id,values);
      else await insert('recurring_rules',{ledger_id,id:b.id,...values,frequency:'once'});
    }
    if(p.goal!==old?.goal && (p.goal||old?.goal)){
      const g=p.goal;
      const prior=await db.getFirstAsync(`SELECT id FROM goals WHERE ledger_id=? AND ${live}`,[ledger_id]);
      if(!g){if(prior)await patch('goals',prior.id,{deleted_at:Date.now()});return;}
      const data={name:g.name,currency,target_minor:g.target,monthly_minor:g.monthly,start_date:g.start,
        auto_save:Number(!!g.auto),next_date:g.next??null,locked:Number(!!g.locked)};
      const goal_id=prior?.id??await insert('goals',{ledger_id,...data});
      if(prior)await patch('goals',prior.id,data);
      // Existing screens append a signed movement for both deposits and withdrawals.
      for(let position=old?.goal?.moves.length??0;position<g.moves.length;position++){
        const m=g.moves[position];
        await insert('goal_moves',{ledger_id,goal_id,currency,position,amount_minor:m.amount,date:m.date,planned:Number(!!m.planned)});
      }
    }
  }
  async function readBook(){
    const profiles={};
    const active=await db.getFirstAsync("SELECT value FROM app_meta WHERE key='active' AND deleted_at IS NULL");
    const ledgers=await db.getAllAsync('SELECT * FROM ledgers WHERE deleted_at IS NULL');
    for(const l of ledgers){
      const rows=(sql)=>db.getAllAsync(sql,[l.id]);
      const accounts=await rows('SELECT opening_minor FROM accounts WHERE ledger_id=? AND deleted_at IS NULL');
      const limits=await rows(`SELECT c.name,b.limit_minor FROM budgets b JOIN categories c ON b.category_id=c.id
        WHERE b.ledger_id=? AND b.period='monthly' AND b.deleted_at IS NULL AND c.deleted_at IS NULL`);
      const entries=await rows(`SELECT e.id,e.amount_minor AS amount,e.currency,e.source,e.time AS timestamp,e.local_minute AS time,
        e.date,e.note,a.name AS account,CASE WHEN e.type='income' THEN 'Income' ELSE c.name END AS category,
        e.created_at AS createdAt,e.fx_rate_to_main AS fxRate,e.amount_main_minor AS mainAmount
        FROM entries e LEFT JOIN accounts a ON a.id=e.account_id LEFT JOIN categories c ON c.id=e.category_id
        WHERE e.ledger_id=? AND e.deleted_at IS NULL ORDER BY e.date DESC, e.time DESC`);
      const bills=await rows(`SELECT id,name,date,amount_minor AS amount,currency,type='income' AS income
        FROM recurring_rules WHERE ledger_id=? AND frequency='once' AND deleted_at IS NULL`);
      const [g]=await rows(`SELECT * FROM goals WHERE ledger_id=? AND deleted_at IS NULL`);
      const goal=g?{name:g.name,target:g.target_minor,monthly:g.monthly_minor,currency:g.currency,start:g.start_date,
        auto:!!g.auto_save,locked:!!g.locked,next:g.next_date,
        moves:await db.getAllAsync(`SELECT amount_minor AS amount,currency,date,planned FROM goal_moves
          WHERE goal_id=? AND deleted_at IS NULL ORDER BY position`,[g.id])}:null;
      profiles[l.local_key]={name:l.name,currency:l.main_currency,demo:!!l.demo,dismissed:l.dismissed,
        opening:accounts.reduce((sum,a)=>sum+a.opening_minor,0),
        entries,bills,goal,limits:categories.map(name=>limits.find(b=>b.name===name)?.limit_minor??0)};
    }
    if(active?.value&&!profiles[active.value])throw Error('Unknown current ledger');
    return {active:active?.value??null,profiles};
  }
  async function load(legacy) {
    await db.execAsync('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON; PRAGMA busy_timeout=5000;');
    const book=await transact(async()=>{
      const {user_version}=await db.getFirstAsync('PRAGMA user_version');
      if(user_version===0){
        const raw=await legacy();
        const data=raw?JSON.parse(raw):{profiles:{},active:null};
        if(!data.profiles||Array.isArray(data.profiles)||typeof data.profiles!=='object'||
          (data.active&&!Object.hasOwn(data.profiles,data.active)))throw Error('Invalid saved data');
        await db.execAsync(schema);
        for(const [key,p] of Object.entries(data.profiles)) await saveProfile(key,prepareProfile(p,uuid));
        if(!data.profiles.personal) await saveProfile('personal',createProfile('Personal',0,0));
        await setActive(data.active);
        await db.execAsync('PRAGMA user_version=1');
      }else if(user_version!==1) throw Error('Unknown database version');
      return readBook();
    });
    snapshot=book;
    return book;
  }
  function save(book){
    return transact(async()=>{
      if(!snapshot)throw Error('Load the ledger before saving');
      for(const [key,p] of Object.entries(book.profiles)){
        if(p!==snapshot.profiles[key]) await saveProfile(key,p,snapshot.profiles[key]);
      }
      if(book.active!==snapshot.active)await setActive(book.active);
    }).then(()=>{snapshot=book;});
  }
  async function remove(table,id){
    if(!['entries','accounts','categories'].includes(table))throw Error('Unsupported record type');
    await transact(async()=>{
      await db.runAsync(`UPDATE ${table} SET deleted_at=? WHERE id=? AND ${live}`,[Date.now(),id]);
    });
    snapshot=null;
  }
  return {load,save,remove};
}
