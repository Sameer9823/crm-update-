# Deploy Checklist

## Pre-Deploy Safety

1. **Back up the database first (a Neon branch)**
   - Create a Neon branch from production: `neon branches create --name deploy-backup-$(date +%s)`
   - Verify the branch is accessible

2. **Run `npx prisma migrate status`**
   - Check for pending migrations
   - **STOP if `20261005063939_add_custom_product_names` (drops the Meeting tables and Lead funnelStage/score/value) or `20261009000000_sync_existing_schema` (contains drops) is pending on a database that holds data you want**

3. **Apply migrations**
   - `npx prisma migrate deploy`

## Migrations Added in Last 30 Days

Run `npx prisma migrate status` and list the migrations added in the last 30 days in order.

## Seed and Sync Commands

From `package.json`:

- `db:sync-sales-permissions` - Syncs sales permissions to the database
- `db:seed-rbac` - Seeds RBAC roles and permissions
- `db:seed-products` - Seeds product catalog

## Required Environment Variables

- `DATABASE_URL` - PostgreSQL connection string (required)
- `DIRECT_URL` - Direct PostgreSQL connection for migrations (required)
- `BETTER_AUTH_SECRET` - Better Auth secret (required)
- `BETTER_AUTH_URL` - Better Auth callback URL (required)
- `OPENAI_API_KEY` - OpenAI API key for AI features (optional)
- `GOOGLE_GENERATIVE_AI_API_KEY` - Google AI API key (optional)
- `CLOUDINARY_CLOUD_NAME` - Cloudinary cloud name for file uploads (optional)
- `CLOUDINARY_API_KEY` - Cloudinary API key (optional)
- `CLOUDINARY_API_SECRET` - Cloudinary API secret (optional)
- `NEXT_PUBLIC_APP_URL` - Application URL for emails (optional)

## Smoke Test

After deployment, verify:

1. **Login** - Can log in with admin credentials
2. **Create a project** - Navigate to Projects → New, create and save
3. **Create a sample request** - Navigate to Samples → New, create and save
4. **Create a quote** - Navigate to Quotes → New, create and save
5. **Approve the quote** - Navigate to the quote, click Approve
6. **Create a sales order** - Navigate to Sales Orders → New, create from approved quote
7. **Run a report** - Navigate to Reports → Product Sales by Employee, verify data loads