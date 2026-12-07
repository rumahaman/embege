# Backup inventory — release preparation (2026-12-07)
Verified production baseline: main d0648ac71b47e47cecb0019ed48de1b56f39dfb5, Vercel dpl_FnfNRE5JrY9W53GBCHbibZr1ex5B (READY). Do not activate production during preparation.
| Asset | Status |
|---|---|
| Git | Backup branch backup/mbg01-pre-mbg02-20261207 created from verified main SHA; independent offline archive pending |
| Vercel | Prior READY deployment verified; rollback not exercised |
| Legacy Sheets | Separate private native copy created; metadata confirms owner-only access and four matching tabs/grid dimensions (Registrasi, Check-in, Kuota, Konfigurasi). Actual row counts/content and restoration not verified. Backup location retained privately, not in Git. |
| Legacy Apps Script | Source, manifest, deployed version, triggers and settings still require owner access/export |
| Supabase | Only staging exists; production project not provisioned; all six production gates false in staging. Schema/data export and restore pending |
| Restore | Isolated recovery test pending |

Security finding: legacy registration workbook has an anyone-with-link reader permission. Original sharing has not been modified. Owner should restrict access after reviewing dependencies; do not publish or duplicate attendee data beyond authorized private backup.
Never commit credentials, contacts, personal data, or backup workbook IDs. Verify registration and worker queue state before rollback. See Batch 04C activation guide.
