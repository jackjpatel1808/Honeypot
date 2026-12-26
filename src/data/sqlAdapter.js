// Adapts a sql.js Database instance to an async SQLite interface compatible with
// browsers, Node.js tests, and native SQLite wrappers.
function normalizeParams(params) {
  if (!params || params.length === 0) return [];
  return params.map((value) => (value === undefined ? null : value));
}

export function createSqlJsAdapter(sqliteDb) {
  return {
    async execAsync(sql) {
      sqliteDb.exec(sql);
    },
    async runAsync(sql, params = []) {
      sqliteDb.run(sql, normalizeParams(params));
      const changes = sqliteDb.getRowsModified();
      return { changes };
    },
    async getAllAsync(sql, params = []) {
      const stmt = sqliteDb.prepare(sql);
      try {
        stmt.bind(normalizeParams(params));
        const rows = [];
        while (stmt.step()) {
          rows.push(stmt.getAsObject());
        }
        return rows;
      } finally {
        stmt.free();
      }
    },
    async getFirstAsync(sql, params = []) {
      const rows = await this.getAllAsync(sql, params);
      return rows[0] ?? null;
    },
    exportBytes() {
      return sqliteDb.export();
    },
    close() {
      sqliteDb.close();
    },
  };
}
