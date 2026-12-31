# Firefly Bills
Bill generator with a shared bill register and a sales dashboard. Static pages in `public/`, two serverless functions in `api/`, one private Vercel Blob store. PDFs are made on the device and are not stored; any saved bill can be opened and downloaded again.

## Setup
Set these on the Vercel project, then redeploy:
- `APP_PASSWORD`: the shared login password. Until it is set, the app refuses all access. Use 12+ characters. Changing it logs every device out.
- A connected **private** Blob store (Vercel adds its variables itself).

## Storage
- `register.json.gz`: every bill, compressed. Each save is one conditional write, so two devices cannot overwrite each other, and a bill number is only used twice if someone confirms it.
- `backups/day-DD.json.gz`: the register before that day's first change, for the last month. `backups/YYYY-MM.json.gz`: the same per month, kept.
- `register.json`: the original file. It is read once to start the new one and never changed.
- Preview deployments use their own copy under `preview/`.

To restore, download a backup from the Blob store in Vercel, and upload it as `register.json.gz` in place of the current file. A device that still holds newer changes to a bill keeps its own copy of that bill.

## Sales
Counts Sent and Approved bills by bill date. The financial year is April to March.

## Tests
`npm test`
