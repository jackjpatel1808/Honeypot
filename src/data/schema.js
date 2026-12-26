export const seedExpenseCategories = [
  'Groceries',
  'Dining Out',
  'Transport',
  'Fuel',
  'Rent',
  'Home',
  'Utilities',
  'Phone & Internet',
  'Healthcare',
  'Entertainment',
  'Shopping',
];

export const seedIncomeCategories = ['Salary', 'Freelance'];

export const seedCategories = [...seedExpenseCategories, ...seedIncomeCategories];

const now =
  "(CAST(strftime('%s','now') AS INTEGER)*1000 + CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";

const audit = `
  id TEXT PRIMARY KEY NOT NULL CHECK (
    length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-'
    AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32
    AND lower(replace(id,'-','')) NOT GLOB '*[^a-f0-9]*'
  ),
  created_at INTEGER NOT NULL DEFAULT ${now},
  updated_at INTEGER NOT NULL DEFAULT ${now},
  deleted_at INTEGER,
  dirty INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0,1))`;

const currency = (name = 'currency') =>
  `${name} TEXT NOT NULL CHECK (length(${name})=3 AND ${name} GLOB '[A-Z][A-Z][A-Z]')`;

const minor = (name = 'amount_minor', signed = false) =>
  `${name} INTEGER NOT NULL CHECK (typeof(${name})='integer' AND ${name} BETWEEN ${
    signed ? '-9007199254740991' : '0'
  } AND 9007199254740991)`;

const source =
  "source TEXT NOT NULL CHECK(source IN ('typed','voice','receipt','notification','bank','import'))";

const entryType = "type TEXT NOT NULL CHECK(type IN ('expense','income'))";

const dateCol = "date TEXT NOT NULL CHECK(length(date)=10 AND date(date,'+0 days') IS date)";

export const tableDefinitions = {
  app_meta: 'key TEXT NOT NULL UNIQUE, value TEXT',
  ledgers: `local_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, ${currency('main_currency')},
    demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0,1)), dismissed TEXT`,
  accounts: `name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('cash','bank','card','upi','savings','credit')),
    ${currency()},
    ${minor('opening_minor', true)},
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
    position INTEGER NOT NULL DEFAULT 0,
    last4 TEXT`,
  categories: `name TEXT NOT NULL,
    ${entryType},
    parent_id TEXT REFERENCES categories(id),
    icon TEXT,
    color TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    CHECK(parent_id IS NOT id)`,
  merchants: `name TEXT NOT NULL,
    last_account_id TEXT REFERENCES accounts(id),
    last_category_id TEXT REFERENCES categories(id)`,
  recurring_rules: `name TEXT NOT NULL,
    ${entryType},
    ${currency()},
    ${minor()},
    frequency TEXT NOT NULL CHECK(frequency IN ('once','daily','weekly','every_n_weeks','monthly','yearly')),
    interval_count INTEGER NOT NULL DEFAULT 1 CHECK(interval_count>0),
    ${dateCol},
    end_date TEXT,
    account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    merchant_id TEXT REFERENCES merchants(id),
    day_of_month INTEGER,
    last_day_of_month INTEGER NOT NULL DEFAULT 0 CHECK (last_day_of_month IN (0,1)),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))`,
  transfers: `entry_id TEXT REFERENCES entries(id),
    from_account_id TEXT REFERENCES accounts(id),
    to_account_id TEXT REFERENCES accounts(id),
    ${minor('from_minor')},
    ${currency('from_currency')},
    ${minor('to_minor')},
    ${currency('to_currency')},
    ${minor('fee_minor')} DEFAULT 0,
    ${dateCol}`,
  entries: `${entryType},
    ${minor()},
    ${currency()},
    fx_rate_to_main TEXT NOT NULL CHECK(CAST(fx_rate_to_main AS REAL)>0),
    ${minor('amount_main_minor')},
    ${currency('main_currency')},
    ${dateCol},
    time INTEGER NOT NULL CHECK(typeof(time)='integer'),
    local_minute INTEGER NOT NULL CHECK(local_minute BETWEEN 0 AND 1439),
    account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    merchant_id TEXT REFERENCES merchants(id),
    note TEXT NOT NULL DEFAULT '',
    split_info TEXT,
    ${minor('fee_minor')} DEFAULT 0,
    recurring_rule_id TEXT REFERENCES recurring_rules(id),
    ${source},
    fee_for_id TEXT REFERENCES entries(id),
    transfer_id TEXT REFERENCES transfers(id),
    CHECK(fee_for_id IS NOT id)`,
  tags: 'name TEXT NOT NULL, color TEXT',
  entry_tags:
    'entry_id TEXT NOT NULL REFERENCES entries(id), tag_id TEXT NOT NULL REFERENCES tags(id)',
  budgets: `account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    ${minor('limit_minor')},
    ${currency()},
    period TEXT NOT NULL CHECK(period IN ('weekly','monthly','custom')),
    start_day INTEGER,
    carry_over INTEGER NOT NULL DEFAULT 0 CHECK (carry_over IN (0,1))`,
  goals: `name TEXT NOT NULL,
    account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    ${currency()},
    ${minor('target_minor')},
    ${minor('monthly_minor')},
    start_date TEXT NOT NULL,
    deadline TEXT,
    auto_save INTEGER NOT NULL DEFAULT 0 CHECK (auto_save IN (0,1)),
    next_date TEXT,
    locked INTEGER NOT NULL DEFAULT 0 CHECK (locked IN (0,1))`,
  goal_moves: `goal_id TEXT NOT NULL REFERENCES goals(id),
    ${dateCol},
    ${minor('amount_minor', true)},
    ${currency()},
    planned INTEGER NOT NULL DEFAULT 0 CHECK (planned IN (0,1)),
    position INTEGER NOT NULL`,
  people: 'name TEXT NOT NULL, note TEXT',
  debts: `person_id TEXT NOT NULL REFERENCES people(id),
    entry_id TEXT REFERENCES entries(id),
    ${currency()},
    ${minor()},
    direction TEXT NOT NULL CHECK(direction IN ('owe','owed')),
    due_date TEXT,
    settled_at INTEGER,
    note TEXT NOT NULL DEFAULT ''`,
  installment_plans: `entry_id TEXT NOT NULL REFERENCES entries(id),
    name TEXT NOT NULL DEFAULT '',
    ${minor('total_minor')},
    ${currency()},
    payment_count INTEGER NOT NULL CHECK(payment_count>0),
    start_date TEXT NOT NULL`,
  installment_payments: `plan_id TEXT NOT NULL REFERENCES installment_plans(id),
    entry_id TEXT REFERENCES entries(id),
    ${dateCol},
    ${minor()},
    ${currency()},
    paid_at INTEGER`,
  attachments:
    'entry_id TEXT NOT NULL REFERENCES entries(id), uri TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER',
  pending_writes: `${source},
    payload TEXT NOT NULL,
    ${currency()},
    due_at INTEGER,
    status TEXT NOT NULL CHECK(status IN ('pending','applied','duplicate','merged','settled','held','dropped'))`,
};

export const tableNames = Object.keys(tableDefinitions);

function tableSQL([name, fields]) {
  const scope = ['app_meta', 'ledgers'].includes(name)
    ? ''
    : 'ledger_id TEXT NOT NULL REFERENCES ledgers(id),';
  return `CREATE TABLE ${name} (${audit}, ${scope} ${fields});
    CREATE TRIGGER protect_${name} BEFORE DELETE ON ${name}
    BEGIN SELECT RAISE(ABORT,'Use a tombstone'); END;
    CREATE TRIGGER touch_${name} AFTER UPDATE OF deleted_at ON ${name}
    WHEN NEW.deleted_at IS NOT OLD.deleted_at
    BEGIN
      UPDATE ${name} SET updated_at=MAX(${now},OLD.updated_at+1),dirty=1 WHERE id=NEW.id;
    END;`;
}

function cascade(name, children, detach = []) {
  const changes = children.map(
    ([table, field]) =>
      `UPDATE ${table} SET deleted_at=NEW.deleted_at WHERE ${field}=NEW.id AND deleted_at IS NULL;`,
  );
  for (const [table, field] of detach) {
    changes.push(
      `UPDATE ${table} SET ${field}=NULL,updated_at=MAX(${now},updated_at+1),dirty=1
       WHERE ${field}=NEW.id AND deleted_at IS NULL;`,
    );
  }
  return `CREATE TRIGGER remove_${name} AFTER UPDATE OF deleted_at ON ${name}
    WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
    BEGIN ${changes.join('\n')} END;`;
}

export const schema = [
  ...Object.entries(tableDefinitions).map(tableSQL),
  `CREATE UNIQUE INDEX account_names ON accounts(ledger_id,name) WHERE deleted_at IS NULL;
   CREATE UNIQUE INDEX category_names ON categories(ledger_id,type,ifnull(parent_id,''),name) WHERE deleted_at IS NULL;
   CREATE UNIQUE INDEX merchant_names ON merchants(ledger_id,name) WHERE deleted_at IS NULL;
   CREATE UNIQUE INDEX tag_names ON tags(ledger_id,name) WHERE deleted_at IS NULL;
   CREATE UNIQUE INDEX tag_links ON entry_tags(entry_id,tag_id) WHERE deleted_at IS NULL;
   CREATE UNIQUE INDEX occurrence ON entries(recurring_rule_id,date) WHERE recurring_rule_id IS NOT NULL AND deleted_at IS NULL;
   CREATE INDEX log_date ON entries(ledger_id,date,time) WHERE deleted_at IS NULL;
   CREATE INDEX fees ON entries(fee_for_id);
   CREATE INDEX legs ON entries(transfer_id);`,
  cascade('entries', [
    ['entries', 'fee_for_id'],
    ['transfers', 'entry_id'],
    ['installment_plans', 'entry_id'],
    ['installment_payments', 'entry_id'],
    ['entry_tags', 'entry_id'],
    ['attachments', 'entry_id'],
    ['debts', 'entry_id'],
  ]),
  `CREATE TRIGGER remove_transfer_from_leg AFTER UPDATE OF deleted_at ON entries
    WHEN NEW.transfer_id IS NOT NULL AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
    BEGIN
      UPDATE transfers SET deleted_at=NEW.deleted_at WHERE id=NEW.transfer_id AND deleted_at IS NULL;
    END;`,
  cascade('transfers', [['entries', 'transfer_id']]),
  cascade('installment_plans', [['installment_payments', 'plan_id']]),
  cascade('goals', [['goal_moves', 'goal_id']]),
  cascade(
    'accounts',
    [
      ['budgets', 'account_id'],
      ['goals', 'account_id'],
    ],
    [
      ['entries', 'account_id'],
      ['merchants', 'last_account_id'],
      ['recurring_rules', 'account_id'],
      ['transfers', 'from_account_id'],
      ['transfers', 'to_account_id'],
    ],
  ),
  cascade(
    'categories',
    [
      ['budgets', 'category_id'],
      ['goals', 'category_id'],
    ],
    [
      ['entries', 'category_id'],
      ['categories', 'parent_id'],
      ['merchants', 'last_category_id'],
      ['recurring_rules', 'category_id'],
    ],
  ),
  cascade('people', [['debts', 'person_id']]),
  cascade('tags', [['entry_tags', 'tag_id']]),
].join('\n');
