# December 2026 Mahjong training archive

The last Scratch C update was **27,950 of 40,000**. Resume from
`scratch-taper-C-27950.pt`. The last numbered checkpoint on Modal was
27,750, so this archive uses the newer `latest.pt` and names it by the
iteration recorded inside it. No Modal storage is required to restore it.

| File in `checkpoints/` | Purpose |
| --- | --- |
| `finetune-20000.pt` | Completed fine-tune. Model tensors matched production at archival time. |
| `scratch-taper-C-27950.pt` | Stopped taper, next update 27,951 |
| `scratch-7000-C-20000.pt` | Completed Scratch C parent for the taper |
| `scratch-16425.pt` | Last update of original scratch training |
| `scratch-7000.pt`, `scratch-9750.pt` | Main branch point and pilot branch point |
| `pilot-9750-{A,B,C}-10000.pt` | Three short experiments from 9,750 |

Every checkpoint includes optimizer state, architecture, schedule configuration,
opponent counters and Python, NumPy and PyTorch random state. All nine passed a
CPU restore through the trainer. Different hardware and worker scheduling can
change subsequent results.

`trainer.tar.gz` bundles the training and evaluation code, scripts, dependencies
list and original 4050 opponent at its required relative path. The snapshot
uses the training changes in the local submodule and the scoring rules from
submodule commit `bfc040e8593398ea62f3a0fbbf990fe3cb490bc9`, before the later
concealed-triplet and kong scoring edits. It is a reconstruction for resuming
training. The original container image is not required.

## Metrics and local backup

`metrics.tar.gz` contains all training windows, status files and evaluations
on the volume, plus `volume-sha256.txt` for the full volume inventory. The
full local mirror including intermediate checkpoints is in the Git-ignored
`subterfuge/logs/modal-archive/` under the main checkout. It is optional for
the restore below. To check it, run `sha256sum -c SHA256SUMS` inside that
directory. The committed files have their own checksum list.

## Verify and restore locally

Run from this directory using Python 3.11 and PyTorch 2.11.0. Use an isolated
environment with the packages in the extracted pyproject.toml.

```bash
sha256sum -c SHA256SUMS
archive=$PWD
work=$(mktemp -d)
tar -xzf trainer.tar.gz -C "$work"
cd "$work"
mkdir run
cp "$archive/checkpoints/scratch-taper-C-27950.pt" run/scratch-latest.pt
PYTHONPATH=. python scripts/paired_train.py scratch \
  checkpoints/run_20260510_222227/model_iter_4050.pt run \
  --resume --iterations 40000 --games 256 --save-every 25 \
  --variant taper --fork-at 20000 --device cpu --stop-after 0
```

This restores and exits without training. To continue locally on a GPU,
replace `--device cpu --stop-after 0` with `--device hybrid --workers 16 --threads 3`.
Keep the original schedule target and baseline path. The completed 20,000
runs need a new continuation schedule to train further.

## Optional future Modal run

Only use these commands when intending to create paid resources again. From
the extracted working directory above, restore the three files needed for
the taper and final comparisons to a fresh volume.

```bash
modal_cli() { uvx --from modal==1.7.1 modal "$@"; }
modal_cli volume create subterfuge-data
modal_cli volume put subterfuge-data "$archive/checkpoints/scratch-taper-C-27950.pt" /paired/scratch-taper-C/scratch/latest.pt
modal_cli volume put subterfuge-data "$archive/checkpoints/scratch-7000-C-20000.pt" /paired/scratch-7000-C/scratch/20000.pt
modal_cli volume put subterfuge-data "$archive/checkpoints/finetune-20000.pt" /paired/full-8201/finetune/20000.pt
modal_cli run --detach scripts/modal_full.py --experiment taper
bash scripts/modal_status.sh scratch-taper-C
```

The launcher sets a new 38,400-second spending window each time. It uses
one L40S and separate CPU evaluations. It never updates production.
