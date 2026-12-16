# CP Puzzles

CP Puzzles is a mobile-first game about the algorithmic decisions behind contest solutions. Practice as a guest or send a friend a link for a 3-, 5-, or 10-minute match.

The active set has 15 puzzles, with five each at Easy, Medium, and Hard. Open **Browse puzzles** to pick a difficulty and a specific puzzle. Easy and Medium are designed for mental play. Hard may benefit from a quick trace on paper.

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

## Deploy the pilot

- Create a Supabase database and use its direct connection or the session pooler for IPv4. The API uses JDBC and the dedicated `cp_puzzles` schema. Leave that schema outside the Supabase Data API's exposed schemas. [Supabase database connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Create a Render Docker web service with root directory `backend` and health check path `/api/puzzles`. Set `DATABASE_URL` to a JDBC URL such as `jdbc:postgresql://HOST:5432/postgres?sslmode=require`, then set `DATABASE_USER`, `DATABASE_PASSWORD`, and `WEB_ORIGIN` to the final frontend origin. [Render Docker guide](https://render.com/docs/docker)
- Create a Cloudflare Pages project with root directory `frontend`, build command `npm run build`, output directory `dist`, and `VITE_API_BASE_URL` set to the Render origin. Open a copied `/challenge/…` URL directly after deploying to check the invite route. [Cloudflare Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)

The API lists the latest versions of the puzzles in the playable set. The starter [puzzles.json](backend/src/main/resources/puzzles.json) also loads so saved drafts and pinned friend matches can still request their original versions. Keep prior version definitions when publishing a content correction.
