# SkillSync

Peer-to-peer skill exchange: list what you know and what you want to learn, get matched with
someone, and meet in a browser video call.

![Video call between two matched users](docs/screenshots/call.png)

| Matching | Dashboard | Mobile |
| --- | --- | --- |
| ![Matching page](docs/screenshots/match.png) | ![Dashboard](docs/screenshots/dashboard.png) | ![Home page on a phone](docs/screenshots/mobile.png) |

The screenshots come from a local run with seed data and test accounts. The camera feeds in the
call are Chromium's built-in test pattern.

## What it does

- **Accounts:** register and sign in with JWT access and refresh tokens. Passwords are hashed
  with bcrypt.
- **Profile:** skills with a proficiency level, learning goals and session preferences.
- **Matching:** a Redis-backed queue pairs users by skills, level, preferences and history.
- **Video calls:** WebRTC with Socket.IO signaling. Only the two matched users can join a call.
- **Shared tools:** code editor, whiteboard and chat for the two people in a session.
- **Progress:** session history, ratings, achievements and a leaderboard.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma with MongoDB ·
Redis · Socket.IO · WebRTC · Vitest

## Run it locally

You need Node.js 22, npm and Docker.

```bash
git clone https://github.com/ronak-kumar-sing/skillsync-platform.git
cd skillsync-platform
npm ci
cp .env.example .env      # works as is for local development
npm run db:setup          # starts MongoDB and Redis, applies the schema, loads seed data
npm run dev
```

Open <http://localhost:3000>. Without Docker, see [DATABASE_SETUP.md](DATABASE_SETUP.md).

### Try a match

1. Register two accounts in two different browsers (or one normal and one private window).
2. Add a skill to each profile.
3. Open **Match** in both, pick the same skill, one as *learning* and one as *teaching*.
4. Both are sent to the same call page. Allow camera and microphone.

## Configuration

| Variable | Needed | Example |
| --- | --- | --- |
| `DATABASE_URL` | Yes | `mongodb://localhost:27017/skillsync?replicaSet=rs0&directConnection=true` |
| `JWT_SECRET` | In production | output of `openssl rand -hex 32` |
| `JWT_REFRESH_SECRET` | In production | a different random value |
| `REDIS_HOST`, `REDIS_PORT` | No (defaults to localhost:6379) | `localhost`, `6379` |
| `REDIS_PASSWORD` | If Redis needs it | `your-redis-password` |
| `FRONTEND_URL` | In production | `https://your-app.example` |
| `NEXT_PUBLIC_TURN_*` | For calls across strict networks | see `.env.example` |

## Check your changes

```bash
npm run type-check
npm run lint
npm run test:run
npm run build
```

CI runs the same four on every pull request. The tests mock the database and browser media, so
they need neither MongoDB nor a camera.

## Project layout

```
src/app/          pages and API routes
src/components/   UI and feature components
src/hooks/        client hooks (auth, sockets, WebRTC, collaboration)
src/services/     matching, sessions, achievements
src/lib/          auth, database, Socket.IO server, validation
prisma/           schema and seed data
```

More: [API](docs/API_DOCUMENTATION.md) · [Deployment](docs/DEPLOYMENT.md)

## Limitations

- There is no public deployment yet.
- Password reset and email verification do not send email.
- The shared code editor, whiteboard and chat open at
  `/demo/collaborative-tools?session=<session id>`, not inside the call page.
- File sharing in chat is not available. The screen share panel in the shared tools only tells
  your partner; use the screen share button in the video call to show your screen.
- Socket.IO rooms are held in memory, so the app runs as a single server instance.
- No TURN server is included.

## License

This project is private and proprietary.
