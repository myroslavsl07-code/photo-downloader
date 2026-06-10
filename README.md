# photo-downloader

Bulk photo downloader for 15 business niches. Pulls from Pixabay first, then tops up from Pexels if a niche doesn't hit the target. Resumable — already-downloaded photos are skipped on re-run.

## Niches (15)

`barbershop`, `salon`, `sto`, `tire`, `dental`, `renovation`, `furniture`, `fitness`, `vet`, `bakery`, `flowers`, `atelier`, `cleaning`, `travel`, `cafe`

## Settings

- **Target per niche:** 300 photos
- **Min width:** 1280 px
- **Output:** `F:/photo-base/<niche>/`
- **Source priority:** Pixabay → Pexels (fallback)

## Usage

Requires Node.js 18+.

```bash
node download.js              # full run
node download.js --dry-run    # config sanity check, no network
```

Or just double-click `запустити.bat` on the Desktop — it runs `npm install` then the downloader.

## How resume works

Each file is named `<source>_<id>.jpg`. On start, the script lists the niche folder and skips any IDs already present. Downloads use a `.part` temp file and atomic rename, so an interrupted run leaves no half-files.

## Tweaking

Edit constants at the top of `download.js`:

- `TARGET_PER_NICHE` — photos per niche
- `MIN_WIDTH` — minimum width filter
- `BASE_DIR` — output root
- `NICHES` — query keywords per niche

API keys are embedded in `download.js`.
