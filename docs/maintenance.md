# Development disk maintenance

Run these commands from the repository root. They manage local development caches only. The shipped application has no maintenance timer or deletion API.

| Command | Effect |
| --- | --- |
| `npm run disk` | Show measured directories, pressure level and the previous run. |
| `npm run clean:preview` | List eligible paths without writing or locking. Append `-- --deep` or `-- --all` for the corresponding manual mode. |
| `npm run clean` | Apply normal age and pressure rules. |
| `npm run clean:deep` | Use shorter retention. Expect some rebuilding. |
| `npm run clean:all -- --yes` | Include even fresh completed incremental sessions. Close development tools first. |

Use `npm run --silent disk -- --json` for machine-readable output. Sizes are logical file bytes before cleanup. Hard links can inflate estimates. A preview does not acquire native locks, so a busy cache may be skipped when applied.

## Scheduling

A Vite server schedules its first check after one minute and checks hourly until closed. Successful npm start, test, package and make lifecycles also schedule checks. A fresh history timestamp skips worker launch for six hours. There is no scan per edit or resident service. A detached low-priority Node worker runs outside the renderer. A per-checkout PID lock guards overlapping runs. The latest 20 summaries live in `node_modules/.cache/starter-maintenance/history.json` and may disappear on reinstall.

Set `DESKTOP_MAINTENANCE=0` in the development environment to disable automatic runs. Manual commands remain available. CI, GitHub Actions, isolated Forge packages and detected signing environments skip scheduling. Use the opt-out for custom local signing workflows. A failed worker does not fail a build.

## Retention and limits

Edit [maintenance.json](../maintenance.json) to change the 6 GiB warning and 10 GiB high thresholds. These are soft limits on the measured directories. The warning is visible in the report. High pressure shortens eligible cache retention. Neither threshold authorizes arbitrary deletion.

- Abandoned Vite `deps_temp_<hash>` trees with recognized file types expire after seven days, or one day under high pressure or manual deep cleanup. The live dependency cache stays in place.
- Completed Rust sessions in local debug and release incremental directories expire after seven days when superseded, or one day under high pressure. Keep the newest per crate unless cold for 30 days under high pressure. Deep mode includes completed sessions after one day. All mode removes the age threshold.
- A working session protects its group. The worker compiles a small temporary Rust guard only if eligible sessions exist. It requires nonblocking locks on the Cargo profile and the individual session. Missing or busy locks, unsupported compilers, custom target environment paths and unfamiliar layouts prevent Rust cleanup. Run with `TEST_RUST_GUARD=1` during `npm test` to exercise the compiler-backed fixture.
- Cargo dependencies, fingerprints, executable files, bundles and signing outputs stay intact. If the target tree remains large, inspect it by profile before deciding whether a deliberate cold rebuild is appropriate.

All modes preserve source, installed dependencies, ordinary app profiles, credentials outside managed scratch space, release files and global caches. Never store valuable files inside generated caches. Unknown output directories, unmarked packages, logs and screenshots require manual review. A zero-candidate report is normal after a fresh build.

## Extending cleanup

Use fixed paths relative to the checkout and validate ownership before deleting. Skip links, locked files and ambiguous input. Add a disposable fixture for each new producer, including its live, stale, linked and malformed states. Verify a second cleanup is empty and the desktop still builds. Keep deletion out of the dev server process and release pipeline.
