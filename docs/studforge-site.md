# StudForge public site

The homepage, guest marketplace, kit pages and business page are Next.js routes under `src/app/studforge`. The workshop and Vault are the static app in `public/studforge`, shown by `/studforge/app` and `/studforge/vault`.

Everything here works with no new settings. Each optional part stays off until its settings and table exist.

## What to turn on

| Part | Needs | Until then |
| --- | --- | --- |
| Guest marketplace | The existing `STUDFORGE_D1_*` settings | `/studforge/marketplace` says the board is offline |
| Business requests and AI early access | D1 and `db/studforge/d1/0017_site.sql` | The business form offers an email link. The AI list says it is offline |
| One free AI design per visitor | The above, `STUDFORGE_OPENAI_API_KEY` and `STUDFORGE_AI_FREE_DAILY` | The designer stays in early access. Access codes still work |

`0017_site.sql` only adds tables and can be run twice.

## Guest marketplace

A post is public only if its owner ticks "Also show it on the public board". The box is off by default, and posts made before this release stay member-only. Guests never receive a member, photo, note, bin name or account ID. They can read, and nothing else.

## Requests

Requests are saved in `sf_leads`. Nothing sends an email when one arrives, so read them with:

```sql
SELECT reference, kind, contact, brief, datetime(created,'unixepoch') FROM sf_leads ORDER BY created DESC;
```

## Free AI designs

`STUDFORGE_AI_FREE_DAILY` is the number of free designs for the whole site each day, from 1 to 1000. It is also the spending limit: each design allows at most 6 server requests, so the daily maximum is that number times 6. One server request can include a retry or a web search. Set a budget on the OpenAI project too.

A visitor gets one free design every 30 days. Visitors are counted by a keyed digest of their network address, so people on one network share it. If the table or database is missing, no free design is given.

## Events

Six events go to Vercel Analytics, with no names, emails or part lists: `explode`, `set_claimed`, `gap_viewed`, `get_pieces_clicked`, `offer_or_order_started` and `order_completed`. Custom events need a Vercel plan that includes them.

## Checks

`npm run studforge:test` includes `scripts/studforge/home.test.mjs`, which covers the public board, requests, the free allowance and camera advice.
