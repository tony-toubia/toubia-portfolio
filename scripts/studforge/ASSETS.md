# StudForge library assets

Run from the repository root with Node 22+ and `npm ci`. The only inputs are published StudForge library files. Personal builds, inventory, bounties and account data stay on device. All commands leave the original files in place.

## Normal workflow

A fresh clone can build and serve the app with no R2 credentials. Kit geometry, piece packs and cards come from the release pinned in `public/studforge/js/asset-release.js`. The private source MPDs, local meshes, piece packs and thumbnails are ignored by Git. For imports, Blender and the complete offline test suite, restore them first using `npm run studforge:assets -- restore` with the account settings below. Use `restore-local` if this worktree already staged the matching release. Both commands default to the ID in `docs/studforge-assets.json`. Use a fresh worktree if a previous release has different files under the same names.

| Command | Result |
| --- | --- |
| `npm run studforge:assets -- stage` | Validate and pack the local library into the ignored `scripts/studforge/.cache/assets/` directory. No network or key needed. |
| `npm run studforge:assets -- sync` | Upload missing objects, read back and hash **all** objects, verify the release manifest last, then record its ID and totals in `docs/studforge-assets.json`. No public access required. |
| `npm run studforge:assets -- restore-local <sha>` | Recover missing originals from a local staged release. Existing files are preserved. |
| `npm run studforge:assets -- restore <sha>` | Same recovery from the private bucket, using the release ID recorded in Git. |
| `npm run studforge:assets -- publish` | Sync, probe each viewer asset via the HTTPS delivery origin, then update the local browser pointer. No deployment or Git operations. |
| `npm run studforge:assets -- local` | Return the browser pointer to local delivery. Restore missing local files first. |
| `npm run studforge:assets:test` | Run transport, budget, restoration, worker and viewer tests against fixtures. |
| `npm run studforge:assets:check` | After staging, load every kit through the viewer using the local Worker and staged packs. Fail on missing meshes or unexpected local requests. |

`npm run studforge:import`, `studforge:backfill`, `backfill-pieces.mjs` and `blender-library.mjs --publish` run the asset step after local changes. Set `SF_ASSET_MODE` to `stage` (default), `sync` (private) or `publish` (delivery already approved and configured). No cloud step runs during the site build. After a failed sync, retry the asset command alone. Imported files remain on disk and the previous browser pointer stays intact.

## Private Cloudflare R2 setup

1. Use a dedicated **Standard** bucket, with public access disabled. In [R2 API tokens](https://developers.cloudflare.com/r2/api/tokens/), create an **Account API token** with **Object Read & Write** for only that bucket. A restore-only machine can use Object Read only.
2. On Windows run `powershell.exe -NoProfile -STA -File scripts/studforge/asset-credentials.ps1 -Account <account-id> -Bucket studforge-assets`. Paste the S3 Access Key ID and Secret Access Key into the local form. It stores encrypted SecureStrings for this Windows user under `%LOCALAPPDATA%\StudForge`. To rotate, revoke the old token, move its XML profile aside and run setup again. On other systems omit `SF_PROFILE` and inject `SF_ACCESS_KEY_ID` and `SF_SECRET_ACCESS_KEY` into the process via a secret manager.
3. Put **non-secret** settings in `scripts/studforge/.cache/assets/import.env` in the importing worktree or supply them as process variables. The latter take priority. Substitute actual usage across the account. Never commit credentials, put them in this file, or set browser environment variables.

```dotenv
SF_ASSET_MODE=sync
SF_PROFILE=windows
SF_BUCKET=studforge-assets
SF_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
SF_USAGE_DATE=<today in UTC, YYYY-MM-DD>
SF_PERIOD_START=<billing period start, YYYY-MM-DD>
SF_USAGE_BYTES=<account storage in bytes, rounded up>
SF_USAGE_WRITES=<Class A operations this billing period>
SF_USAGE_READS=<Class B operations this billing period>
```

Check the dashboard before cloud work each UTC day. Use the higher of peak and current storage for the period and include recent activity absent from delayed metrics. Refresh the date and baseline before syncing. A stale check stops cloud requests. To continue imports offline use `SF_ASSET_MODE=stage`. Keep a single publishing worktree and preserve its ignored usage journal. A second machine needs to account for the first machine's usage.

[Standard includes 10 GB-month, 1 million Class A operations and 10 million Class B operations per month](https://developers.cloudflare.com/r2/pricing/). The importer stops at conservative local limits of 8 GB, 750,000 writes/listings and 5 million reads. It reserves a full release plus up to 100 list pages before network access, including on failed attempts. Unchanged objects take no additional storage in R2. The ledger can overestimate usage after repeated syncs. It cannot enforce an account-wide spending cap. Other clients and public traffic count too. Never advance the period early to bypass a stop.

## Release format and recovery

Objects have immutable SHA-256 keys below `studforge/v1/`. The gzipped release index maps set numbers to geometry packs, individual part IDs to the smallest matching pack, collection IDs to compressed piece packs, and IDs to PNG cards and private compressed MPD sources. Standalone molds are packed separately. Only MPDs present in the source catalog are archived. Source-only CRLF line endings normalize to LF. The gzip header's operating system byte is pinned, so Windows, macOS and Linux builds of the same library produce the same release ID. Kit definitions, metadata, credits, licenses, catalogs and the browser pointer remain in Git.

Use a clean checkout of the matching revision for recovery. Run `restore` with the 64-character hash, then `stage` and `npm run studforge:test`. Review differences before committing. A failed or interrupted transfer can be retried. Existing files are never replaced during restore. The uploader conditionally creates objects and never deletes or replaces remote content.

## Browser delivery

The bucket stays private. The deployed Worker at `https://studforge-assets.tony-e40.workers.dev` uses `delivery-worker.mjs` and `wrangler.jsonc` with a private R2 binding. It accepts GET only, reads at most one object per request and excludes source archives. The [Workers Free daily limit](https://developers.cloudflare.com/workers/platform/limits/) is 100,000 requests shared across the account. At that limit requests can fail until the quota resets. Keep the Worker on Free and check usage before large jobs. No importer credentials belong on the Worker or site.

1. After approving public delivery, bind the intended bucket to `ASSETS`. Use a dedicated HTTPS origin. A compatible CDN must serve only the allowed paths, preserve the compressed bytes without Content-Encoding, and send `Access-Control-Allow-Origin: *`. Do not enable the R2 development URL.
2. Set `SF_ASSET_ORIGIN` to the HTTPS origin without a path or trailing slash and run `publish`. Commit the generated pointer alongside the matching indexes and receipt. Test a preview with a large kit, an individual part, Collection, and blocked remote requests before deploying.
3. For new or changed assets use `SF_ASSET_MODE=publish` on the publishing workstation. A successful import verifies the private and public release and updates the pointer. Commit the pointer, receipt, kit definitions, indexes and credits together. `stage` and `sync` alone do not change the live viewer. Vercel builds directly from Git, so ignored files on your workstation cannot fill gaps in a deployed release.
4. To roll back, redeploy the last working Vercel deployment or restore the previous matching pointer, receipt and indexes. Use `local` only with a complete local tree for development. The Git revision before the cleanup retains the originals. Never rewrite shared history as part of a release.

## Future AWS S3 move

Keep keys, bytes, index format and viewer code identical. Copy the immutable prefix to a private Standard bucket, or restore from R2 and run a fresh sync to S3. Use `SF_PROVIDER=s3`, the target `SF_REGION` and `SF_BUCKET`. Clear `SF_PROFILE` and `SF_ENDPOINT` from the effective settings. Inject temporary `SF_ACCESS_KEY_ID`, `SF_SECRET_ACCESS_KEY` and `SF_SESSION_TOKEN` from AWS. Update usage settings for the destination and verify the new receipt. No ambient AWS credentials are used. Confirm AWS pricing and credits separately. The local R2 thresholds cannot predict AWS costs.

Point a read-only CDN at the allowed paths and run `publish` with the new origin before switching the site. Retain the R2 release until the new host has been verified and the rollback window is closed.
