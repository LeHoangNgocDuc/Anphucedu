#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
python3 tools/sync_folder.py "$@"
