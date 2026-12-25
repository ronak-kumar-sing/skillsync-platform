# API

All routes are under `/api` on the app's own origin. Send `Authorization: Bearer <accessToken>`
on every route marked **Yes**. Errors are returned as `{ "error": "message" }` with a matching
status code. The source of truth is `src/app/api/`.

## Authentication

| Method and path | Token | Purpose |
| --- | --- | --- |
| `POST /auth/register` | No | `{ email, username, password, timezone }`. Returns `data.user`, `data.accessToken`, `data.refreshToken` |
| `POST /auth/login` | No | `{ email, password }`. Same response shape |
| `POST /auth/refresh` | No | Refresh token from the cookie or the body |
| `POST /auth/logout` | No | Clears the refresh cookie |
| `GET /auth/me` | Yes | The signed-in user in `data.user` |
| `PUT /auth/change-password` | Yes | Change the password |
| `POST /auth/password-reset` | No | Start a reset. No email is sent yet |
| `POST /auth/password-reset/confirm` | No | Finish a reset |

## Profile and skills

| Method and path | Token | Purpose |
| --- | --- | --- |
| `GET`, `PUT /profile` | Yes | Read or update the profile |
| `GET /profile/completion` | Yes | What is still missing |
| `PUT /profile/preferences` | Yes | Session and communication preferences |
| `GET /profile/skills` | No | The skill catalogue |
| `POST /profile/skills` | Yes | `{ skillId, proficiencyLevel }` |
| `PUT`, `DELETE /profile/skills/{skillId}` | Yes | Change level or remove |
| `POST /profile/goals` | Yes | Create a learning goal |
| `PUT`, `DELETE /profile/goals/{goalId}` | Yes | Change or remove a goal |
| `GET /skills` | Yes | The skill catalogue |

## Matching and sessions

| Method and path | Token | Purpose |
| --- | --- | --- |
| `POST /match/find` | Yes | `{ preferredSkills, sessionType, maxDuration, urgency }`. Poll until it returns a session |
| `POST`, `GET`, `DELETE /matching/queue` | Yes | Join, check or leave the queue |
| `GET /matching/queue/stats` | Optional | Queue totals |
| `POST`, `GET /matching/queue/cleanup` | Yes | Queue maintenance. Any signed-in user can call it |
| `GET /matching/metrics` | Yes | Match totals |
| `GET /sessions/{id}` | Yes | A session you take part in |
| `POST /sessions/{id}/complete` | Yes | End it, with optional `{ rating, feedback }` |
| `GET`, `POST /sessions/{id}/feedback` | Yes | Detailed feedback |
| `GET /sessions/active`, `history`, `analytics`, `insights` | Yes | Your sessions |

## Progress

| Method and path | Token | Purpose |
| --- | --- | --- |
| `GET /achievements`, `GET /achievements/stats` | Yes | Your achievements |
| `POST /achievements/check` | Yes | Award anything newly earned |
| `GET /leaderboard` | Yes | `category`, `timeframe`, `limit`, `offset` |
| `GET /dashboard/stats`, `activity`, `analytics`, `sessions`, `suggestions`, `achievements/recent` | Yes | Dashboard data |
| `GET /monitoring/dashboard`, `GET /monitoring/metrics` | Yes | Server metrics |

## Real-time events

The client calls `GET /api/socket` once, then connects to Socket.IO with `auth: { token }`.
Video calls and the shared tools use the `/collaboration` namespace.

| Client sends | Others in the session receive |
| --- | --- |
| `join_session`, `leave_session` | `user_joined_session`, `user_left_session`, `session_ready` |
| `webrtc_offer`, `webrtc_answer`, `webrtc_ice_candidate` | the same events |
| `code_change`, `cursor_position` | the same events |
| `whiteboard_draw`, `whiteboard_clear` | the same events |
| `chat_message` | `chat_message` (the sender gets it too) |
| `typing_start`, `typing_stop` | `user_typing` |

A socket can only join a session it takes part in, and can only send events to a session it has
joined.
