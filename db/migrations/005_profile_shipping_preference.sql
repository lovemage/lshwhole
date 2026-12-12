-- 會員預設收件方式：7-11 店到店（記錄常用門市）或宅配（delivery_address）
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS shipping_method TEXT CHECK (shipping_method IN ('CVS', 'HOME'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cvs_store_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cvs_store_name TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cvs_store_address TEXT;

-- 既有會員已填地址者視為宅配
UPDATE profiles SET shipping_method = 'HOME'
 WHERE shipping_method IS NULL AND coalesce(trim(delivery_address), '') <> '';
