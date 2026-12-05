"""Test the path-policy audit with synthetic archives, not local standards."""
import hashlib
import io
from pathlib import Path
import runpy
import tarfile
import tempfile
import unittest

scope = runpy.run_path(str(Path(__file__).with_name('verify-plugin-package-scope.py')))
verify = scope['verify']


class PackageScope(unittest.TestCase):
    def make(self, path, extras=(), omitted=None, include_checkout_members=False, contents=None):
        contents = contents or {}
        names = scope['EXACT']
        if include_checkout_members:
            names = names | scope['BOUND_MEMBERS']
        with tarfile.open(path, 'w:gz') as output:
            for name in sorted(names - {omitted}):
                member = tarfile.TarInfo(f'package/{name}')
                body = contents.get(name, b'x')
                member.size = len(body)
                output.addfile(member, io.BytesIO(body))
            for member in extras:
                output.addfile(member)

    def test_runtime_notes_and_optional_readmes_are_in_scope(self):
        with tempfile.TemporaryDirectory() as scratch:
            archive = Path(scratch) / 'test.tgz'
            extras = [tarfile.TarInfo(f'package/{name}') for name in scope['OPTIONAL_READMES']]
            self.make(archive, extras)
            report = verify(archive)
            self.assertEqual(report['archive_members'], len(scope['EXACT']) + len(extras))
            raw = archive.read_bytes()
            self.assertEqual(report['archive_sha256'], hashlib.sha256(raw).hexdigest())
            self.assertEqual(report['archive_bytes'], len(raw))
            self.assertFalse(report['runtime_release'])

    def test_reject_raw_originals_review_materials_duplicates_and_links(self):
        forbidden = [tarfile.TarInfo(name) for name in (
            'package/docs/standards/example.pdf',
            'package/docs/standards-audit/reference-files.sha256',
            'package/docs/standards-audit/geometry-audit.json',
            'package/docs/evidence/test.svg',
            'package/src/renamed.PDF',
            'package/index.js',
            'package/spec/delivery-v1.0/MANIFEST.json',
            'package/src/../index.js',
            '../package/index.js',
        )]
        link = tarfile.TarInfo('package/src/bad.js')
        link.type = tarfile.SYMTYPE
        link.linkname = '../index.js'
        forbidden.append(link)
        with tempfile.TemporaryDirectory() as scratch:
            archive = Path(scratch) / 'test.tgz'
            for member in forbidden:
                with self.subTest(member=member.name):
                    self.make(archive, [member])
                    with self.assertRaises(ValueError):
                        verify(archive)

    def test_windows_aliases_and_file_directory_collisions_are_not_installable_rosters(self):
        with tempfile.TemporaryDirectory() as scratch:
            archive = Path(scratch) / 'test.tgz'
            for conflict in (
                ('src/Layout.js', 'src/layout.js'),
                ('src/layout.js', 'src/layout.js/index.js'),
                ('src/Layout.js/index.js', 'src/layout.js'),
                ('src/Sub/first.js', 'src/sub/second.js'),
                ('src/CON.js',),
                ('src/layout./index.js',),
                ('src/' + 'nested/' * 32 + 'index.js',),
                ('src/' + 'a' * 510 + '.js',),
            ):
                with self.subTest(conflict=conflict):
                    self.make(archive, [tarfile.TarInfo(f'package/{name}') for name in conflict])
                    with self.assertRaises(ValueError):
                        verify(archive)
            valid = ['src/Layout/a.js', 'src/Layout/b.js', 'src/layout.js']
            self.make(archive, [tarfile.TarInfo(f'package/{name}') for name in valid])
            self.assertEqual(verify(archive)['archive_members'], len(scope['EXACT']) + len(valid))

    def test_selected_checkout_members_match_bytes_not_only_names(self):
        with tempfile.TemporaryDirectory() as scratch:
            checkout = Path(scratch) / 'checkout'
            archive = Path(scratch) / 'test.tgz'
            for name in scope['BOUND_MEMBERS']:
                member = checkout / name
                member.parent.mkdir(parents=True, exist_ok=True)
                member.write_bytes(b'x')
            self.make(archive, include_checkout_members=True)
            actual = verify(archive, checkout)
            self.assertFalse(actual['runtime_release'])
            self.assertEqual(actual['selected_checkout_sha256'], {
                name: hashlib.sha256(b'x').hexdigest() for name in scope['BOUND_MEMBERS']
            })
            for name in sorted(scope['BOUND_MEMBERS']):
                with self.subTest(name=name):
                    self.make(archive, contents={name: b'y'}, include_checkout_members=True)
                    self.assertNotIn('selected_checkout_sha256', verify(archive))
                    with self.assertRaisesRegex(ValueError, 'checkout member byte mismatch'):
                        verify(archive, checkout)
            self.make(archive)  # The path-only mode does not require the renderer gate file.
            verify(archive)
            with self.assertRaisesRegex(ValueError, 'required checkout comparison member'):
                verify(archive, checkout)

    def test_missing_technical_notes_are_not_silently_accepted(self):
        with tempfile.TemporaryDirectory() as scratch:
            archive = Path(scratch) / 'test.tgz'
            self.make(archive, omitted='docs/standards-audit/glyph-records.yaml')
            with self.assertRaisesRegex(ValueError, 'required package member'):
                verify(archive)


if __name__ == '__main__':
    unittest.main()
