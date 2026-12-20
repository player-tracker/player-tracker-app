#!/usr/bin/env python3
"""Fail the push if any module imports a file that is not in the repository.

Runs against a clean clone of a ref (default: origin/main), not a working copy,
so a file that exists locally but was never committed is caught here.

Usage:
  python3 scripts/verify-imports.py                 # clean clone of origin/main
  python3 scripts/verify-imports.py --local         # current working tree (fast, less strict)
  python3 scripts/verify-imports.py --ref HEAD      # a specific ref

Exit code 0 means every relative import, script src and stylesheet link resolves.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile

IMPORT_RE = re.compile(r"""(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]""")
SCRIPT_RE = re.compile(r"""<(?:script|link)[^>]*(?:src|href)=["']([^"']+)["']""")
SKIP = ('http://', 'https://', '//', 'data:', '#', 'mailto:', 'tel:')


def walk_files(root):
    for base, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules', 'dist')]
        for f in files:
            if f.endswith(('.js', '.mjs', '.html', '.css')):
                yield os.path.join(base, f)


def check(root):
    missing = []
    for path in walk_files(root):
        rel = os.path.relpath(path, root)
        if '/web/' not in '/' + rel and not rel.startswith('web/'):
            continue
        try:
            text = open(path, encoding='utf-8', errors='ignore').read()
        except OSError:
            continue
        # ignore commented-out code: a usage line in a comment is not an import
        text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
        text = '\n'.join(line.split('//')[0] for line in text.splitlines())
        refs = []
        if path.endswith(('.js', '.mjs')):
            refs = [m for m in IMPORT_RE.findall(text) if m.startswith('.')]
        elif path.endswith('.html'):
            refs = [m for m in SCRIPT_RE.findall(text) if not m.startswith(SKIP)]
        for ref in refs:
            target = os.path.normpath(os.path.join(os.path.dirname(path), ref.split('?')[0].split('#')[0]))
            if os.path.isdir(target):
                target = os.path.join(target, 'index.html')
            candidates = [target, target + '.js', target + '.mjs', target + '.css', target + '.html']
            if not any(os.path.isfile(c) for c in candidates):
                missing.append((rel, ref))
    return missing


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--local', action='store_true', help='check the working tree instead of a clean clone')
    ap.add_argument('--ref', default='origin/main')
    ap.add_argument('--remote', default=None, help='git remote or URL to clone (default: the origin of this repo)')
    args = ap.parse_args()

    if args.local:
        root = os.getcwd()
        cleanup = None
    else:
        tmp = tempfile.mkdtemp(prefix='pt-verify-')
        cleanup = tmp
        remote = args.remote
        if not remote:
            remote = subprocess.check_output(['git', 'remote', 'get-url', 'origin'], text=True).strip()
        clone = subprocess.run(['git', 'clone', '-q', '--depth', '1', '--branch', args.ref.split('/')[-1], remote, tmp],
                               capture_output=True, text=True)
        if clone.returncode != 0:
            print('clone failed:', clone.stderr.strip()[:300])
            return 2
        root = tmp

    try:
        missing = check(root)
    finally:
        if cleanup:
            shutil.rmtree(cleanup, ignore_errors=True)

    if not missing:
        print('imports: ok - every referenced file exists')
        return 0
    print('imports: %d unresolved reference(s)' % len(missing))
    for src, ref in sorted(missing):
        print('  %s -> %s' % (src, ref))
    print('\nPUSH BLOCKED: commit the missing files or fix the import paths.')
    return 1


if __name__ == '__main__':
    sys.exit(main())
