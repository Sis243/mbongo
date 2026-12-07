#!/usr/bin/env python3
"""Prepare a portable pre-data schema from a Neon custom-format backup.

The original archive remains unchanged. Only Neon's internal pg_attver column
storage attributes are omitted; standard PostgreSQL rejects these attributes.
Data and post-data must still be restored directly from the original archive.
"""
import argparse
from pathlib import Path
import re
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('archive', type=Path)
parser.add_argument('schema_output', type=Path)
args = parser.parse_args()
if not args.archive.is_file() or args.schema_output.exists():
    parser.error('Provide an existing archive and a new output path')
result = subprocess.run([
    'pg_restore', '--section=pre-data', '--no-owner', '--no-privileges',
    '--file=-', str(args.archive.resolve()),
], check=True, capture_output=True)
schema = result.stdout.decode('utf-8')
portable, count = re.subn(
    r'^ALTER TABLE ONLY [^\r\n]+ ALTER COLUMN [^\r\n]+ SET \(pg_attver=\d+\);\r?\n',
    '', schema, flags=re.MULTILINE,
)
if 'pg_attver' in portable:
    raise SystemExit('Unrecognized Neon metadata: review schema before restoring')
with args.schema_output.open('x', encoding='utf-8', newline='\n') as output:
    output.write(portable)
print(f'Portable schema prepared; {count} internal Neon storage attributes omitted')
