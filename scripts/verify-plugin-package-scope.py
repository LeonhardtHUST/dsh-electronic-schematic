#!/usr/bin/env python3
"""Inspect package paths and optionally compare selected bytes without installing."""
import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import sys
import tarfile

# Independent of package.json so widening files does not silently widen this audit.
EXACT = frozenset({
    'package.json', 'README.md', 'LICENSE', 'index.js', 'cordis.patch.yml',
    'dist/client.js', 'icon.svg', 'docs/DETAIL.md',
    'docs/standards-audit/glyph-records.yaml',
    'assets/reader-samples/reader-photo.png', 'assets/reader-samples/SOURCE.md',
})
# The packer also includes the README beside entries in these documented trees.
OPTIONAL_READMES = frozenset({'docs/standards-audit/README.md', 'spec/dsh-schematic-spec/README.md'})
SPEC_ROOTS = (
    'spec/dsh-schematic-spec/examples/', 'spec/dsh-schematic-spec/prompts/',
    'spec/dsh-schematic-spec/registry/', 'spec/dsh-schematic-spec/schema/',
)
MAX_MEMBERS = 1024
MAX_ARCHIVE_BYTES = 8 * 1024 * 1024
MAX_PAYLOAD_BYTES = 32 * 1024 * 1024
BOUND_MEMBERS = frozenset({
    'docs/standards-audit/glyph-records.yaml',
    'dist/client.js',
    'src/render/verification.js',
})


def allowed(name):
    if len(name) > 512:
        return False
    parts = name.split('/')
    if len(parts) > 32 or any(not part or part.startswith('.') for part in parts):
        return False
    if any(part in ('node_modules', '__pycache__') for part in parts):
        return False
    if not all(re.fullmatch(r'[A-Za-z0-9_.-]+', part) for part in parts):
        return False
    if any(
        part.endswith('.')
        or re.fullmatch(r'CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]', part.split('.', 1)[0], re.I)
        for part in parts
    ):
        return False
    if name in EXACT or name in OPTIONAL_READMES:
        return True
    if re.fullmatch(r'locale/[A-Za-z0-9_-]+\.json', name):
        return True
    if name.startswith('src/'):
        return PurePosixPath(name).suffix == '.js'
    return name.startswith(SPEC_ROOTS) and PurePosixPath(name).suffix in {'.json', '.md', '.yaml'}


def match_member(archive, member, checkout, name):
    expected = checkout / name
    # This mode compares fixed file paths in the caller's trusted checkout,
    # never follows a selected local member outside it, and doesn't extract.
    if expected.resolve(strict=True) != expected or not expected.is_file():
        raise ValueError('expected regular checkout member')
    if member.size == 0 or expected.stat().st_size != member.size:
        raise ValueError(f'checkout member size mismatch: {name}')
    digest = hashlib.sha256()
    with archive.extractfile(member) as actual, expected.open('rb') as local:
        remaining = member.size
        while remaining:
            length = min(remaining, 64 * 1024)
            chunk = actual.read(length)
            if len(chunk) != length or chunk != local.read(length):
                raise ValueError(f'checkout member byte mismatch: {name}')
            digest.update(chunk)
            remaining -= length
        if local.read(1):
            raise ValueError(f'checkout member grew while comparing: {name}')
    return digest.hexdigest()


def check_portable_path(name, paths):
    # The allowlist admits only ASCII components. Require one spelling and one
    # kind (file or implicit directory) per case-insensitive path.
    prefix = ''
    parts = name.split('/')
    for index, part in enumerate(parts):
        prefix = f'{prefix}/{part}' if prefix else part
        entry = (prefix, index == len(parts) - 1)
        if paths.setdefault(prefix.lower(), entry) != entry:
            raise ValueError('ambiguous package path on a case-insensitive filesystem')


def verify(path, checkout=None):
    if not path.is_file():
        raise ValueError('invalid archive file')
    with path.open('rb') as stream:
        raw = stream.read(MAX_ARCHIVE_BYTES + 1)
    if not raw or len(raw) > MAX_ARCHIVE_BYTES:
        raise ValueError('invalid archive size')
    if checkout is not None:
        checkout = checkout.resolve(strict=True)
    names = set()
    paths = {}
    checked = {}
    payload = 0
    # Inspect the same byte snapshot identified by the receipt, without extraction.
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r|gz') as archive:
        for member in archive:
            if len(names) >= MAX_MEMBERS or member.type not in (tarfile.REGTYPE, tarfile.AREGTYPE):
                raise ValueError('unexpected non-regular archive member or member count')
            if not member.name.startswith('package/'):
                raise ValueError('unexpected archive root')
            name = member.name.removeprefix('package/')
            if name in names or not allowed(name):
                raise ValueError('duplicate or out-of-scope package member')
            check_portable_path(name, paths)
            payload += member.size
            if member.size < 0 or payload > MAX_PAYLOAD_BYTES:
                raise ValueError('oversized archive payload')
            names.add(name)
            if checkout is not None and name in BOUND_MEMBERS:
                checked[name] = match_member(archive, member, checkout, name)
    if not EXACT.issubset(names):
        raise ValueError('required package member is absent')
    if checkout is not None and checked.keys() != BOUND_MEMBERS:
        raise ValueError('required checkout comparison member is absent')
    return {
        'schema_version': 'plugin-package-scope/1.0',
        'scope': ('regular-paths-and-selected-checkout-bytes-no-licensing-verdict'
                  if checkout is not None else 'regular-member-paths-only-no-licensing-verdict'),
        **({'selected_checkout_sha256': dict(sorted(checked.items()))} if checkout is not None else {}),
        'archive_sha256': hashlib.sha256(raw).hexdigest(),
        'archive_bytes': len(raw),
        'archive_members': len(names),
        'payload_bytes': payload,
        'glyph_technical_notes_present': True,
        'runtime_release': False,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path, help='Vite+ generated plugin tarball (.tgz)')
    parser.add_argument('--match-checkout', action='store_true',
                        help='compare fixed local Client, gate and audit-note bytes')
    args = parser.parse_args()
    try:
        checkout = Path(__file__).resolve().parent.parent if args.match_checkout else None
        print(json.dumps(verify(args.archive, checkout), indent=2))
    except (OSError, ValueError, tarfile.TarError, EOFError):
        print('PLUGIN_PACKAGE_SCOPE_INVALID', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
