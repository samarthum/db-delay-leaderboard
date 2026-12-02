# Self-built monthly data (fallback)

Builds piebro's monthly parquet (`data-YYYY-MM.parquet`) ourselves from his `raw_data`, so a new month can go live
before he publishes. Verified byte-for-byte equivalent (EXCEPT ALL both ways) for every month since 2026-10.

- `fused.py`: raw DB API parquet -> piebro-identical monthly file in one DuckDB session (~7 min/month, 14 threads).
- `month.sh YEAR MONTH [THREADS]`: downloads the month's raw data from Hugging Face, then runs `fused.py`.
- `verify_final.py OURS THEIRS`: prints IDENTICAL or the differences.
- `fallback.sh [YYYY-MM]`: what the timer runs. Before piebro publishes (from the 3rd), it uploads our file to
  the GitHub release `monthly-fallback`, which `scripts/compute.py` reads. After he publishes, it verifies ours
  against his and removes ours from the release.
- `gp-fallback.service` / `.timer`: systemd user units (05:30 UTC on the 2nd-10th).

Runs on the netcup VPS from this checkout. Code is here; data, state and the log live in `$GP_WORK`
(default `~/gp-selfbuild`):

    ~/gp-selfbuild/piebro      clone of piebro/deutsche-bahn-data with its .venv (uv sync); raw_data lands here
    ~/gp-selfbuild/fast        our monthly files      ~/gp-selfbuild/published  his, for verification
    ~/gp-selfbuild/state       YYYY-MM.verified / .uploaded / .different   ~/gp-selfbuild/fallback.log

Install or update the units:

    cp scripts/selfbuild/gp-fallback.{service,timer} ~/.config/systemd/user/
    systemctl --user daemon-reload && systemctl --user enable --now gp-fallback.timer

Needs `gh` logged in with push access to this repo, `uv`, and about 20 GB RAM.
