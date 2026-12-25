# Deployment

SkillSync has not been deployed by this repository's maintainers yet. This page lists what a
deployment needs.

## Requirements

- **A long-running Node.js server.** Socket.IO is attached to the Next.js HTTP server by
  `src/pages/api/socket.ts` and keeps its rooms in that process, so use a web service (for
  example Render, Railway, Fly.io or a VM). Vercel Functions now support WebSockets, but this
  app would first need its socket server moved into a function and its rooms shared through
  Redis.
- **One instance.** Socket.IO rooms live in memory. More instances need a shared adapter.
- **MongoDB replica set**, for example MongoDB Atlas.
- **Redis**, for the matching queue.
- **HTTPS.** Browsers only allow camera and microphone access on HTTPS or `localhost`.
- **A TURN server** if users are on strict networks. Without one, some calls cannot connect.

## Steps

```bash
npm ci
npm run build
npm run db:push
npm run db:seed   # first deployment only
npm run start
```

Set these environment variables on the host (see `.env.example`):

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | MongoDB connection string |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Required in production, two different random values |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | Redis connection |
| `FRONTEND_URL` | The public URL, used for Socket.IO CORS |
| `NEXT_PUBLIC_TURN_*` | Optional, set before `npm run build` |

## Check a deployment

Register two users in two browsers, add a skill to each, start matching in both, and confirm
that the call connects, the session ends and the rating is saved.

## Known gaps before real users

- Password reset and email verification do not send email.
- Login rate limits are kept in memory, so they reset when the server restarts.
