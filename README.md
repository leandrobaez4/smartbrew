# Mercado Libre Affiliate Automation MVP

A full-stack local application to discover products from Mercado Libre Argentina, manage affiliate links, generate copy via OpenAI, render vertical video reels via Remotion, and publish them to Instagram automatically.

## Requirements
- Docker Compose
- Node.js 22 LTS

## Quick Start
1. `cp .env.example .env`
2. `docker compose up --build`
3. Run migrations and seed:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. Access `http://localhost:4193/admin/login` (admin@example.com / change-me)
5. Access the public landing page at `http://localhost:4193/productos`

## Documentation
- [Architecture](docs/architecture.md)
- [Mercado Libre Setup](docs/mercado-libre-setup.md)
- [Meta Setup](docs/meta-setup.md)
- [Demo Guide](docs/demo.md)

## United States preview

The public preview lives at `/us` and `/us/products`. With no configuration it shows three clearly marked example products and no purchase links. On localhost, visit `/?country=US` or `/?country=AR` to simulate the country suggestion. The country selector stores the manual choice in a cookie; direct country URLs always work.

To curate up to five US products, set `SMARTBREW_US_PRODUCTS_JSON` to a JSON array, for example:

```json
[{"slug":"coffee-kit","title":"Coffee kit","description":"A compact brewing kit.","shopifyProductUrl":"https://shop.smartbrew.tech/products/coffee-kit","published":true}]
```

Only published entries with a valid product URL under `shop.smartbrew.tech` get a buy link. The page displays no local price; Shopify remains the source of price, availability and delivery. Keep `published` false until the Shopify checkout and fulfillment flow is ready.

## Database migrations

Prisma Migrate is the source of truth for the database schema.

- During development, change `prisma/schema.prisma` and run `npm run db:migrate -- --name <change>`.
- Commit the generated directory under `prisma/migrations/`.
- Vercel runs `npm run vercel-build`, which generates Prisma Client and applies pending migrations with `prisma migrate deploy` before building Next.js.
- Do not use `prisma db push` against shared or production databases.

The first deployment of this migration workflow detects the pre-existing production database, records `20260923173000_baseline` as already applied, and then switches to normal `prisma migrate deploy` behavior. It refuses to overwrite a different, non-empty Prisma migration history.
