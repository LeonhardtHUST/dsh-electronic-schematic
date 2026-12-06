#!/usr/bin/env python3
"""Read V1 polarity placement from a current-build SVG (no archive digest pin).

Reuses the archived readers from docs/evidence/rlc-backends/readback-voltage-polarity.py.
The output is bound to the input bytes and states the fixture convention.
"""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import xml.etree.ElementTree as ET
from decimal import Decimal as D

HERE = pathlib.Path(__file__).resolve().parent
ARCHIVE = HERE.parent / 'rlc-backends' / 'readback-voltage-polarity.py'
spec = importlib.util.spec_from_file_location('archive_polarity', ARCHIVE)
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)
READERS = {'circuitikz': archive.circuitikz, 'schemdraw': archive.schemdraw}


def read(path, backend):
    raw = path.read_bytes()
    root = ET.fromstring(raw)
    measured = READERS[backend](root)
    return {
        'schema': 'rlc-current-polarity/1.0',
        'scope': 'current-build-placement-only-no-electrical-or-standards-verdict',
        'artifact_sha256': hashlib.sha256(raw).hexdigest(),
        'backend': backend,
        'expected_convention': 'this fixture is drawn left-positive, right-negative',
        'measurement': measured,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--svg', type=pathlib.Path, required=True)
    parser.add_argument('--backend', choices=sorted(READERS), required=True)
    args = parser.parse_args()
    print(json.dumps(read(args.svg, args.backend), default=lambda value: format(D(value).normalize(), 'f'), indent=2))
