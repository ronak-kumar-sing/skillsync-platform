# Database setup

SkillSync stores its data in **MongoDB** through Prisma, and uses **Redis** for the matching queue.

## MongoDB must be a replica set

Prisma needs transactions on MongoDB, and MongoDB only offers them on a replica set. A plain
single `mongod` will fail on the first write. MongoDB Atlas clusters are already replica sets.

## Local setup with Docker

```bash
cp .env.example .env
npm run db:setup
```

`db:setup` starts MongoDB (as a one-node replica set) and Redis, pushes the Prisma schema and
loads the seed data (skills and achievements).

| Command | What it does |
| --- | --- |
| `npm run db:start` | Start MongoDB and Redis |
| `npm run db:stop` | Stop them |
| `npm run db:push` | Apply `prisma/schema.prisma` to the database |
| `npm run db:seed` | Load seed data |
| `npm run db:studio` | Browse the data |
| `npm run db:reset` | Delete all data and reapply the schema |

## Without Docker

Point `DATABASE_URL` at a MongoDB replica set (an Atlas connection string works) and set
`REDIS_HOST`, `REDIS_PORT` and `REDIS_PASSWORD`. Then run `npm run db:push && npm run db:seed`.

## Existing databases

`MatchingQueue.userId` is now unique. If a database already has two queue rows for one user,
clear the `matching_queue` collection before `db:push`.
