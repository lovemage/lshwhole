# Lsx Wholesale - 前端應用

這是 Lsx Wholesale 批發電商平台的 Next.js 前端應用。

## 快速開始

### 安裝依賴
\\\ash
npm install
\\\

### 配置環境變數
在 \web\ 目錄建立 \.env.local\ 文件：
\\\nv
DATABASE_URL=postgresql://user:password@host:5432/db
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=at_least_8_characters
ADMIN_JWT_SECRET=your_admin_jwt_secret
\\\

### 啟動開發伺服器
\\\ash
npm run dev
\\\

伺服器將在 \http://localhost:3000\ 啟動

## 常用命令

| 命令 | 說明 |
|------|------|
| \
pm run dev\ | 啟動開發伺服器 |
| \
pm run build\ | 構建生產版本 |
| \
pm start\ | 運行生產版本 |
| \
pm run type-check\ | TypeScript 類型檢查 |

## 頁面導航

| 頁面 | URL |
|------|-----|
| 首頁 | http://localhost:3000 |
| 產品列表 | http://localhost:3000/products |
| 產品詳情 | http://localhost:3000/products/1 |
| 購物車 | http://localhost:3000/cart |
| 結帳 | http://localhost:3000/checkout |
| 登入 | http://localhost:3000/login |
| 註冊 | http://localhost:3000/register |
| 後台管理 | http://localhost:3000/admin |

## 技術棧

- **框架**：Next.js 14 (App Router)
- **語言**：TypeScript
- **樣式**：Tailwind CSS v4
- **後端**：PostgreSQL（Railway）＋ 自建 Email／密碼認證
- **部署**：Vercel

## 完整文檔

請查看根目錄的 \README.md\ 獲取完整的項目文檔。

## Railway 部署

Next.js 應用與 PostgreSQL 都在同一個 Railway 專案，Email 使用 Resend。

1. 專案內建立 PostgreSQL 服務，應用服務設定 `DATABASE_URL=${{Postgres.DATABASE_URL}}`。
2. 依 `railway.env.example` 設定其餘環境變數。
3. 部署。`npm start` 會先執行 `db/migrations/*.sql`（每個檔案只跑一次），再依 `ADMIN_EMAIL`／`ADMIN_PASSWORD` 建立或更新管理員，最後啟動網站。

變更 schema 時，在 `db/migrations/` 新增下一個編號的 SQL 檔，不要修改已套用的檔案。
根目錄的 `migrations*.sql` 是 Supabase 時期的舊檔，僅供參考。

