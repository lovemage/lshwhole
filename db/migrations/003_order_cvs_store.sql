-- 結帳時客人選擇的 7-11 取貨門市
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cvs_store_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cvs_store_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cvs_store_address TEXT;
