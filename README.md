# CP Puzzles

CP Puzzles is a mobile-first game about the algorithmic decisions behind contest solutions. Practice as a guest or send a friend a link for a 3-, 5-, or 10-minute match.

The active set has 55 puzzles: 35 Easy, 15 Medium, and 5 Hard. Open **Browse puzzles** to pick a difficulty and a specific puzzle. Easy and Medium are designed for mental play. Hard may benefit from a quick trace on paper.

In **Play a Friend**, choose one difficulty for all five puzzles or choose Mixed for Easy → Medium → Medium → Hard → Easy. Both players get the same ordered pack and time limit.

## Run locally

Use Java 21 or newer, Maven 3.9 or newer, PostgreSQL 16 or newer, and Node 22.12 or newer.

1. In PostgreSQL, create a database and a login that owns it. For a local development instance, connect as its admin with `psql -d postgres` and run the following. Replace the sample password.

   ```sql
   CREATE ROLE cp_puzzles LOGIN PASSWORD 'local-development';
   CREATE DATABASE cp_puzzles OWNER cp_puzzles;
   ```

2. Start the API. Spring Boot creates the `cp_puzzles` schema and loads the puzzle bank on startup.

   ```sh
   cd backend
   DATABASE_PASSWORD=local-development mvn spring-boot:run
   ```

3. Start the website in a second terminal. Vite forwards local `/api` calls to Spring Boot on port 8080.

   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

   Open [the puzzle browser](http://localhost:5173/?view=library) or [Maximum Meetings](http://localhost:5173/?puzzle=meetings) to try a puzzle directly. Use separate browser profiles when testing two players on the same machine.

Use `mvn package` in `backend` and `npm run build` in `frontend` for production builds.

## Learn Spring Boot through Maximum Meetings

Try the API before looking at the UI code.

```sh
curl -s http://localhost:8080/api/puzzles/meetings

curl -s http://localhost:8080/api/puzzles/meetings/attempts \
  -H 'Content-Type: application/json' \
  -d '{"version":2,"blockIds":["start","pick","count"]}'
```

The second request returns `KNOWN_WRONG` with actual output `1` and expected output `2`. Change `start` to `end` and submit again to get `CORRECT`.

1. [CpPuzzlesApplication.java](backend/src/main/java/com/cppuzzles/CpPuzzlesApplication.java) starts the app. `@SpringBootApplication` scans this package for Spring-managed objects and enables automatic configuration. The web starter supplies the embedded HTTP server. The JDBC starter supplies a connection pool and `JdbcClient` once the database settings are present.
2. [PuzzleController.java](backend/src/main/java/com/cppuzzles/PuzzleController.java) receives the request. `@PostMapping` connects the URL to the `grade` method. `@PathVariable` supplies `meetings` and `@RequestBody` turns the JSON into an `Answer` record. Spring provides a `PuzzleService` through the controller constructor.
3. [PuzzleService.java](backend/src/main/java/com/cppuzzles/PuzzleService.java) checks the version and asks [PuzzleRepository.java](backend/src/main/java/com/cppuzzles/PuzzleRepository.java) for the saved definition. The repository binds the ID and version to SQL parameters, then maps the JSONB columns to Java records. The controller returns the public `Puzzle` record for GET requests.
4. [PuzzleGrader.java](backend/src/main/java/com/cppuzzles/PuzzleGrader.java) validates the block IDs, checks the reviewed answers, and returns the appropriate feedback. Spring serializes the `Feedback` record as JSON. The current puzzles and reviewed answers live in [playable-puzzles.json](backend/src/main/resources/playable-puzzles.json).
5. [ChallengeService.java](backend/src/main/java/com/cppuzzles/ChallengeService.java) calls the same grader. Its `@Transactional` submission method locks the match row, checks for a stored attempt with the same ID, checks the deadline for a new attempt, and saves the verdict. PostgreSQL releases the row lock when the transaction ends. The same lock protects final reads from racing an accepted last attempt.

For a short exercise, send an empty `blockIds` array and trace the HTTP 400 through the grader and [ApiErrors.java](backend/src/main/java/com/cppuzzles/ApiErrors.java). Then send three distinct blocks in an unreviewed order and compare that successful HTTP response with the validation error.

## Deploy on Vercel and Render

| Service | Project root | Configuration |
| --- | --- | --- |
| Vercel frontend | `frontend` | [vercel.json](frontend/vercel.json) runs the Vite build and serves the React app when a friend opens an invite URL directly. |
| Render API | `backend` | [render.yaml](render.yaml) creates a Docker web service from [backend/Dockerfile](backend/Dockerfile) and probes `/api/puzzles` for readiness. |
| PostgreSQL | Managed separately | Use your existing PostgreSQL database, a Supabase project, or a Render Postgres instance. Spring Boot creates and seeds the `cp_puzzles` schema. |

1. **Vercel.** Import the GitHub repo, set **Root Directory** to `frontend`, and note the production domain under **Domains**. The project uses the **Vite** preset with `npm ci`, `npm run build`, and output `dist`. If Vercel runs a first deployment before the API URL is available, redeploy in step 4. [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite)
2. **PostgreSQL.** Get the database host, port, database name, username, and password. For Supabase, use its direct connection or the IPv4 session pooler on port 5432. Leave `cp_puzzles` outside the Supabase Data API's exposed schemas. If using Render Postgres, use its internal host and port and place the API and database in the same region. [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres), [Render Postgres connections](https://render.com/docs/postgresql-creating-connecting)
3. **Render.** Choose **New → Blueprint** and connect the same GitHub repo. Render reads `render.yaml` from the repository root. Enter these values when prompted. [Render Blueprints guide](https://render.com/docs/infrastructure-as-code)

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | JDBC URL such as `jdbc:postgresql://HOST:5432/DB_NAME?sslmode=require` |
   | `DATABASE_USER` | Database username from the provider |
   | `DATABASE_PASSWORD` | Database password |
   | `WEB_ORIGIN` | Vercel production origin, for example `https://your-project.vercel.app`, with no path or trailing slash |

   `WEB_ORIGIN` tells the API which browser origin to allow and which domain to use for friend invites. The Blueprint uses Render's free web service plan, which can take time to wake up after inactivity. [Render free plan behavior](https://render.com/docs/free)
4. **Connect the frontend.** Once Render is healthy, set `VITE_API_BASE_URL` in the Vercel **Production** environment to the Render origin, for example `https://cp-puzzles-api.onrender.com`, then redeploy. Vite embeds the URL at build time. Keep database credentials in Render. [Vercel environment variables](https://vercel.com/docs/environment-variables)
5. **Smoke test.** Open `https://YOUR-RENDER-SERVICE.onrender.com/api/puzzles` and check for 55 puzzles. On Vercel, open **Browse puzzles** and submit a solution. Then create a friend match and open the copied invite URL in a separate browser profile.

The API lists the latest versions of the puzzles in the playable set. The starter [puzzles.json](backend/src/main/resources/puzzles.json) also loads so saved drafts and pinned friend matches can still request their original versions. Keep prior version definitions when publishing a content correction.

Friend matches use the selected count of 1 to 10 distinct puzzles and choose the pack when both players are ready. The server excludes any puzzle either player has already solved, even if a newer version exists. Practice and match solves follow signed-in accounts. Guest solves are tracked per browser. If too few eligible puzzles remain for the count and difficulty, the match stays in the lobby.

### Google sign-in and player profiles

1. In Google Cloud, configure the Google Auth Platform consent screen and create an OAuth client of type **Web application**. Add the production Vercel origin and `http://localhost:5173` to **Authorized JavaScript origins**. If the consent screen is in testing mode, add the accounts you will use as test users.
2. Set the same client ID as `VITE_GOOGLE_CLIENT_ID` in Vercel and `GOOGLE_CLIENT_ID` in Render, then redeploy both. For local development, set the first variable in the Vite process and the second in the Spring Boot process. The popup flow uses the public client ID.
3. Open **Your profile** from Home. On the first sign-in, choose a username. The public profile is available at `/profile/<username>`. The browser stays signed in for 30 days from sign-in, including after it closes. Signing out ends the session in that browser.

Spring Security verifies the Google credential when the app creates a session. The session uses an HTTP-only cookie and PostgreSQL stores a hash of its token. Vercel forwards `/api/me` and its subpaths to Render so the browser can use the cookie on the website's own origin. If the Render hostname changes, update the account rewrite in `frontend/vercel.json` as well as `VITE_API_BASE_URL`. Set Render's `WEB_ORIGIN` to the production website origin to authorize writes from that website and issue Secure cookies.
