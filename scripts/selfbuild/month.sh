#!/bin/bash
# month.sh YEAR MONTH [THREADS] : download raw (if needed) + fused build -> $GP_WORK/fast/data-YYYY-MM.parquet
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
HERE=$(cd "$(dirname "$0")" && pwd)
W=${GP_WORK:-$HOME/gp-selfbuild}
Y=$1; M=$((10#$2)); MP=$(printf "%02d" $M); TH=${3:-14}
cd "$W/piebro"
MB=$(date -d "$Y-$MP-01 - 1 month" +%-m); YB=$(date -d "$Y-$MP-01 - 1 month" +%Y); LDB=$(date -d "$Y-$MP-01 - 1 day" +%-d)
MA=$(date -d "$Y-$MP-01 + 1 month" +%-m); YA=$(date -d "$Y-$MP-01 + 1 month" +%Y)
t=$(date +%s)
uv run --python 3.13 --with "huggingface_hub[cli]" hf download piebro/deutsche-bahn-data --repo-type=dataset \
  --include "raw_data/year=$YB/month=$MB/day=$LDB/*" --include "raw_data/year=$Y/month=$M/*" \
  --include "raw_data/year=$YA/month=$MA/day=1/*" --local-dir . > /dev/null 2>&1
echo "download $(( $(date +%s) - t ))s"
FILES=$(.venv/bin/python -c "import sys; sys.path.insert(0,'scripts'); import parse_monthly_xml as p; print(' '.join(str(f.resolve()) for f in p.get_parquet_files($Y,$M)))")
mkdir -p "$W/fast"
.venv/bin/python "$HERE/fused.py" "$W/fast/data-$Y-$MP.parquet" $Y $M $TH $FILES
