import "server-only";
import { Pool, types, type PoolClient } from "pg";

/**
 * PostgreSQL 資料層。提供鏈式查詢（from/select/eq/insert...），回傳 { data, error, count }。
 * 所有值都走參數化查詢；所有識別字都經過 ident() 白名單檢查。
 */

// bigint / numeric 以 number 回傳，timestamptz 以 ISO 字串回傳
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.NUMERIC, Number);
types.setTypeParser(types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());

const globalForPool = globalThis as unknown as { pgPool?: Pool };

export function pool(): Pool {
  if (!globalForPool.pgPool) {
    if (!process.env.DATABASE_URL) throw new Error("Missing DATABASE_URL");
    globalForPool.pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX || 10),
    });
    globalForPool.pgPool.on("error", (err) => console.error("PostgreSQL pool error:", err));
  }
  return globalForPool.pgPool;
}

/** 在單一交易內執行；fn 拋出例外時全部還原。fn 內只能使用傳入的 client。 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** 可直接回覆給使用者的錯誤；在交易中拋出會觸發還原。 */
export class UserError extends Error {
  constructor(message: string, readonly status = 400, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export interface DbError {
  message: string;
  code: string;
  details?: string;
}

export type DbResult<T> =
  | { data: T; error: null; count: number | null }
  | { data: null; error: DbError; count: null };

// 外鍵：子表.欄位 → 父表（供巢狀 select 使用；父表主鍵皆為 id）
const FOREIGN_KEYS: Record<string, Record<string, string>> = {
  product_images: { product_id: "products" },
  product_variants: { product_id: "products" },
  product_tag_map: { product_id: "products", tag_id: "tags" },
  product_category_map: { product_id: "products", category_id: "categories" },
  order_items: { order_id: "orders", product_id: "products" },
  blog_post_tag_map: { blog_post_id: "blog_posts", tag_id: "tags" },
};

const PRIMARY_KEYS: Record<string, string> = {
  profiles: "user_id",
  wallets: "user_id",
  admin_sub_accounts: "user_id",
  shipping_settings: "key",
  system_settings: "key",
  banner_settings: "page_type",
};

const JSON_COLUMNS = new Set(["specs", "options", "value", "payload", "diff", "permissions"]);
// shipping_settings.value 是 NUMERIC，不是 JSONB
const isJsonColumn = (table: string, column: string) =>
  JSON_COLUMNS.has(column) && !(table === "shipping_settings" && column === "value");

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Invalid identifier: ${name}`);
  return `"${name}"`;
};

const splitTopLevel = (input: string) => {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
};

const EMBED = /^(?:([a-z_][a-z0-9_]*)\s*:\s*)?([a-z_][a-z0-9_]*)(!inner)?\s*\(([\s\S]*)\)$/;

const joinRelation = (parent: string, parentAlias: string, child: string, childAlias: string) => {
  const toOne = Object.entries(FOREIGN_KEYS[parent] || {}).find(([, target]) => target === child);
  if (toOne) return { many: false, on: `${childAlias}."id" = ${parentAlias}.${ident(toOne[0])}` };
  const toMany = Object.entries(FOREIGN_KEYS[child] || {}).find(([, target]) => target === parent);
  if (toMany) return { many: true, on: `${childAlias}.${ident(toMany[0])} = ${parentAlias}."id"` };
  throw new Error(`No relationship between ${parent} and ${child}`);
};

/** 解析 select 字串；nested 為 true 時輸出 jsonb 運算式，否則輸出欄位清單。 */
const compileSelect = (table: string, alias: string, select: string, nested: boolean) => {
  const columns: string[] = [];
  const pairs: string[] = [];
  const inner: string[] = [];
  let star = false;

  for (const part of splitTopLevel(select)) {
    const embed = EMBED.exec(part);
    if (embed) {
      const [, label, child, isInner, childSelect] = embed;
      const childAlias = `${alias}_${columns.length + pairs.length}`;
      const relation = joinRelation(table, alias, child, childAlias);
      const object = compileSelect(child, childAlias, childSelect, true).expression;
      const value = relation.many ? `coalesce(jsonb_agg(${object}), '[]'::jsonb)` : object;
      const sub = `(select ${value} from ${ident(child)} ${childAlias} where ${relation.on})`;
      const name = label || child;
      columns.push(`${sub} as ${ident(name)}`);
      pairs.push(`'${name}', ${sub}`);
      if (isInner) inner.push(child);
    } else if (part === "*") {
      star = true;
      columns.push(`${alias}.*`);
    } else {
      columns.push(`${alias}.${ident(part)}`);
      pairs.push(`'${part}', ${alias}.${ident(part)}`);
    }
  }

  const object = `jsonb_build_object(${pairs.join(", ")})`;
  const expression = star ? (pairs.length ? `to_jsonb(${alias}) || ${object}` : `to_jsonb(${alias})`) : object;
  return { columns: columns.join(", "), expression: nested ? expression : "", inner };
};

const OPERATORS: Record<string, string> = {
  eq: "=",
  neq: "<>",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  like: "like",
  ilike: "ilike",
};

type Filter = { column: string; op: string; value: unknown } | { or: Array<{ column: string; op: string; value: unknown }> };
type Row = Record<string, unknown>;

// 呼叫端沿用未定型的資料列

export class QueryBuilder<T = any[]> implements PromiseLike<DbResult<T>> {
  private action: "select" | "insert" | "update" | "delete" = "select";
  private returning: string | null = null;
  private filters: Filter[] = [];
  private orders: string[] = [];
  private limitCount: number | null = null;
  private offsetCount = 0;
  private rows: Row[] = [];
  private conflict: { columns: string[]; ignore: boolean } | null = null;
  private wantCount = false;
  private headOnly = false;
  private cardinality: "many" | "single" | "maybe" = "many";

  constructor(private readonly table: string) {
    ident(table);
  }

  select(columns = "*", options: { count?: "exact"; head?: boolean } = {}) {
    this.returning = columns;
    this.wantCount = options.count === "exact";
    this.headOnly = Boolean(options.head);
    return this;
  }
  insert(values: Row | Row[]) {
    this.action = "insert";
    this.rows = Array.isArray(values) ? values : [values];
    return this;
  }
  upsert(values: Row | Row[], options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.insert(values);
    this.conflict = {
      columns: (options.onConflict || PRIMARY_KEYS[this.table] || "id").split(",").map((c) => c.trim()),
      ignore: Boolean(options.ignoreDuplicates),
    };
    return this;
  }
  update(values: Row) {
    this.action = "update";
    this.rows = [values];
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }

  private where(column: string, op: string, value: unknown) {
    this.filters.push({ column, op, value });
    return this;
  }
  eq(column: string, value: unknown) { return this.where(column, "eq", value); }
  neq(column: string, value: unknown) { return this.where(column, "neq", value); }
  gt(column: string, value: unknown) { return this.where(column, "gt", value); }
  gte(column: string, value: unknown) { return this.where(column, "gte", value); }
  lt(column: string, value: unknown) { return this.where(column, "lt", value); }
  lte(column: string, value: unknown) { return this.where(column, "lte", value); }
  in(column: string, values: readonly unknown[]) { return this.where(column, "in", values); }
  is(column: string, value: null | boolean) { return this.where(column, "is", value); }
  not(column: string, op: "is", value: null) { return this.where(column, `not.${op}`, value); }

  /** 例：or("sku.ilike.%a%,title_zh.ilike.%a%") */
  or(expression: string) {
    const terms = expression.split(/,(?=[a-z_][a-z0-9_]*\.(?:eq|neq|gte?|lte?|i?like|is)\.)/);
    this.filters.push({
      or: terms.map((term) => {
        const match = /^([a-z_][a-z0-9_]*)\.(eq|neq|gte?|lte?|i?like|is)\.([\s\S]*)$/.exec(term);
        if (!match) throw new Error("Invalid or() expression");
        return { column: match[1], op: match[2], value: match[2] === "is" ? null : match[3] };
      }),
    });
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}) {
    this.orders.push(`t.${ident(column)} ${options.ascending === false ? "desc" : "asc"}`);
    return this;
  }
  limit(count: number) {
    this.limitCount = count;
    return this;
  }
  range(from: number, to: number) {
    this.offsetCount = from;
    this.limitCount = to - from + 1;
    return this;
  }
  single<R = any>() {
    this.cardinality = "single";
    return this as unknown as QueryBuilder<R>;
  }
  maybeSingle<R = any>() {
    this.cardinality = "maybe";
    return this as unknown as QueryBuilder<R | null>;
  }
  returns<R>() {
    return this as unknown as QueryBuilder<R>;
  }

  private compileTerm(term: { column: string; op: string; value: unknown }, alias: string, params: unknown[]) {
    const column = `${alias}.${ident(term.column)}`;
    if (term.op === "is") return `${column} is ${term.value === null ? "null" : term.value ? "true" : "false"}`;
    if (term.op === "not.is") return `${column} is not null`;
    params.push(term.value);
    if (term.op === "in") return `${column} = any($${params.length})`;
    return `${column} ${OPERATORS[term.op]} $${params.length}`;
  }

  private compileWhere(params: unknown[], innerRelations: string[]) {
    const conditions: string[] = [];
    const related = new Map<string, string[]>(innerRelations.map((r) => [r, []]));
    for (const filter of this.filters) {
      if ("or" in filter) {
        conditions.push(`(${filter.or.map((t) => this.compileTerm(t, "t", params)).join(" or ")})`);
      } else if (filter.column.includes(".")) {
        const [relation, column] = filter.column.split(".");
        const list = related.get(relation);
        if (!list) throw new Error(`Filter on ${relation} requires ${relation}!inner`);
        list.push(this.compileTerm({ ...filter, column }, "r", params));
      } else {
        conditions.push(this.compileTerm(filter, "t", params));
      }
    }
    for (const [relation, list] of related) {
      const { on } = joinRelation(this.table, "t", relation, "r");
      conditions.push(`exists (select 1 from ${ident(relation)} r where ${[on, ...list].join(" and ")})`);
    }
    return conditions.length ? ` where ${conditions.join(" and ")}` : "";
  }

  private bind(column: string, value: unknown, params: unknown[]) {
    params.push(value !== null && isJsonColumn(this.table, column) ? JSON.stringify(value) : value);
    return `$${params.length}`;
  }

  private async run(): Promise<{ rows: any[]; count: number | null }> {
    const params: unknown[] = [];
    const table = ident(this.table);

    if (this.action === "select") {
      const compiled = compileSelect(this.table, "t", this.returning || "*", false);
      const where = this.compileWhere(params, compiled.inner);
      let count: number | null = null;
      if (this.wantCount) {
        const result = await pool().query(`select count(*) as count from ${table} t${where}`, params);
        count = result.rows[0].count;
        if (this.headOnly) return { rows: [], count };
      }
      let sql = `select ${compiled.columns} from ${table} t${where}`;
      if (this.orders.length) sql += ` order by ${this.orders.join(", ")}`;
      const selectParams = [...params];
      if (this.limitCount !== null) {
        selectParams.push(this.limitCount);
        sql += ` limit $${selectParams.length}`;
      }
      if (this.offsetCount) {
        selectParams.push(this.offsetCount);
        sql += ` offset $${selectParams.length}`;
      }
      return { rows: (await pool().query(sql, selectParams)).rows, count };
    }

    const returning = this.returning ? ` returning ${compileSelect(this.table, "t", this.returning, false).columns}` : "";

    if (this.action === "insert") {
      if (!this.rows.length) return { rows: [], count: null };
      const columns = [...new Set(this.rows.flatMap((r) => Object.keys(r).filter((k) => r[k] !== undefined)))];
      const tuples = this.rows.map(
        (row) => `(${columns.map((c) => (row[c] === undefined ? "default" : this.bind(c, row[c], params))).join(", ")})`
      );
      let sql = columns.length
        ? `insert into ${table} as t (${columns.map(ident).join(", ")}) values ${tuples.join(", ")}`
        : `insert into ${table} as t default values`;
      if (this.conflict) {
        const target = this.conflict.columns.map(ident).join(", ");
        const updates = columns.filter((c) => !this.conflict!.columns.includes(c));
        const assignments = (updates.length ? updates : this.conflict.columns).map((c) => `${ident(c)} = excluded.${ident(c)}`);
        sql += ` on conflict (${target}) do ${this.conflict.ignore ? "nothing" : `update set ${assignments.join(", ")}`}`;
      }
      return { rows: (await pool().query(sql + returning, params)).rows, count: null };
    }

    if (!this.filters.length) throw new Error(`Refusing to ${this.action} ${this.table} without a filter`);

    if (this.action === "update") {
      const values = this.rows[0];
      const columns = Object.keys(values).filter((c) => values[c] !== undefined);
      if (!columns.length) throw new Error("No columns to update");
      const set = columns.map((c) => `${ident(c)} = ${this.bind(c, values[c], params)}`).join(", ");
      const where = this.compileWhere(params, []);
      return { rows: (await pool().query(`update ${table} as t set ${set}${where}${returning}`, params)).rows, count: null };
    }

    const where = this.compileWhere(params, []);
    return { rows: (await pool().query(`delete from ${table} as t${where}${returning}`, params)).rows, count: null };
  }

  private async execute(): Promise<DbResult<T>> {
    try {
      const { rows, count } = await this.run();
      if (this.cardinality === "many") {
        const data = this.headOnly || (this.action !== "select" && !this.returning) ? null : rows;
        return { data: data as T, error: null, count };
      }
      if (rows.length > 1 || (rows.length === 0 && this.cardinality === "single")) {
        return {
          data: null,
          error: { code: "NOT_SINGLE_ROW", message: `Expected a single row, got ${rows.length}` },
          count: null,
        };
      }
      return { data: (rows[0] ?? null) as T, error: null, count };
    } catch (err) {
      return { data: null, error: toDbError(err), count: null };
    }
  }

  then<A = DbResult<T>, B = never>(
    onfulfilled?: ((value: DbResult<T>) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

const toDbError = (err: unknown): DbError => {
  const e = err as { message?: string; code?: string; detail?: string };
  return { message: e?.message || String(err), code: e?.code || "", details: e?.detail };
};

const client = {
  from: (table: string) => new QueryBuilder(table),
  async rpc(name: string, args: Row): Promise<DbResult<any>> {
    try {
      const keys = Object.keys(args);
      const call = keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(", ");
      const { rows } = await pool().query(`select * from ${ident(name)}(${call})`, keys.map((k) => args[k]));
      return { data: rows, error: null, count: null };
    } catch (err) {
      return { data: null, error: toDbError(err), count: null };
    }
  },
};

export const db = () => client;
