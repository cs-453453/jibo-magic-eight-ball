#!/usr/bin/env python3
"""Build the BEacon ZIP (dist/MagicEightBall.zip) for Store -> Upload ZIP or a release.

    python3 tools/package.py [--output dist/MagicEightBall.zip]

The ZIP is flat, with manifest.json at the top (BEam's asset-pack format). It is deterministic
(sorted entries, fixed timestamps, no exec bits) and checked against BEacon's limits: 32 MB
compressed, 64 MB expanded, 1,024 entries. DEVELOPMENT.md, banner.png, tests/ and tools/ stay out.
"""
import argparse
import hashlib
import json
import struct
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
MAX_ZIP, MAX_EXPANDED, MAX_ENTRIES = 32 * 1024 * 1024, 64 * 1024 * 1024, 1024
STAMP = (2026, 1, 1, 0, 0, 0)
FILES = ['manifest.json', 'icon.png', 'README.md', 'LICENSE', 'package.json', 'index.html', 'index.js', 'game.js', 'settings.js']
FOLDERS = ['answer']


def check_package():
    manifest = json.loads((HERE / 'manifest.json').read_text())
    package = json.loads((HERE / 'package.json').read_text())
    if manifest.get('type') != 'skill' or not manifest.get('supported'):
        sys.exit('manifest.json needs type "skill" and a "supported" version')
    if manifest['version'] != package['version']:
        sys.exit('manifest.json and package.json versions differ')
    if package['name'] != '@be/eightball' or package['jibo']['type'] != 'asset-pack':
        sys.exit('package.json must be the @be/eightball asset-pack')
    if not (HERE / package.get('main', 'index.js')).is_file():
        sys.exit('the package main is missing')
    width, height = struct.unpack('>II', (HERE / 'icon.png').read_bytes()[16:24])
    if (width, height) != (330, 330):
        sys.exit('icon.png must be exactly 330x330, it is %dx%d' % (width, height))
    return manifest['version']


def collect():
    names = list(FILES)
    for folder in FOLDERS:
        names += sorted(p.relative_to(HERE).as_posix() for p in (HERE / folder).rglob('*')
                        if p.is_file() and '__pycache__' not in p.parts and not p.name.startswith('.'))
    return {name: (HERE / name).read_bytes() for name in sorted(names)}


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--output', type=Path, default=HERE / 'dist' / 'MagicEightBall.zip')
    args = parser.parse_args()
    version = check_package()
    entries = collect()
    if len(entries) > MAX_ENTRIES:
        sys.exit('%d entries; BEacon accepts %d' % (len(entries), MAX_ENTRIES))
    if sum(len(data) for data in entries.values()) > MAX_EXPANDED:
        sys.exit('expanded size is over %d bytes' % MAX_EXPANDED)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(args.output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in entries.items():
            info = zipfile.ZipInfo(name, STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, data)
    size = args.output.stat().st_size
    if size > MAX_ZIP:
        sys.exit('%d bytes compressed; BEacon accepts %d' % (size, MAX_ZIP))
    digest = hashlib.sha256(args.output.read_bytes()).hexdigest()
    print('%s  version %s  %d files  %d bytes  sha256 %s' % (args.output, version, len(entries), size, digest))


if __name__ == '__main__':
    main()
