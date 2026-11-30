# Changing the database

The code in `supabase/migrations/` is the source of truth for the database. Every change that
has been applied to the live project is recorded in the history table the free Supabase CLI
uses (`supabase_migrations.schema_migrations`), so you can always see whether the live database
matches the code. Nothing here costs money.

## The rules

1. **Never change the live database by hand** without a migration file in this repository.
2. One file per change: `supabase/migrations/<YYYYMMDDHHMMSS>_<what_it_does>.sql`
   (lowercase letters, digits and `_`). A test checks the name.
3. Every change ships with an undo script, `supabase/rollback/<same name>_down.sql`
   (a test checks this too), and, when it touches security, a check in `supabase/tests/`.
4. Changes that delete or rewrite data need the owner's approval first.

## Applying a change

### Option A: Supabase CLI (free, from your computer)

```sh
npx supabase@2.122.1 login                                  # opens the browser once
npx supabase@2.122.1 link --project-ref ozhmnwivrarfzpdfokdm   # asks for the database password
npx supabase@2.122.1 migration list    # local vs live: a blank "remote" column = not applied yet
npx supabase@2.122.1 db push           # applies only the missing changes and records them
```

Type the database password yourself; never put it in the repository or a chat.

### Option B: Supabase SQL editor (how it's done today)

1. Open the project's SQL editor and run the new migration file.
2. Record it: run `npm run db:history -- <version>` (for example `npm run db:history -- 20261130000000`),
   paste the output into the SQL editor and run it. It only adds missing rows, so running it
   twice is harmless.
3. Run the tests in `supabase/tests/` that cover the change. Each one ends with
   `... TEST PASSED ...` and rolls back everything it created.

## Checking the live database matches the code

In the SQL editor:

```sql
select version, name from supabase_migrations.schema_migrations order by version;
```

Every file in `supabase/migrations/` should appear in the list, and nothing else. The
Supabase dashboard's **Database → Migrations** page shows the same list.

## Undoing a change

Run the matching file from `supabase/rollback/`, then remove its row:

```sql
delete from supabase_migrations.schema_migrations where version = '<version>';
```
