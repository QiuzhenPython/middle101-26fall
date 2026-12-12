"""Prepare the generated book's styles and sidebar behavior for Pages."""

from hashlib import sha256
from html import escape
import os
from pathlib import Path
from shutil import copyfile
import tarfile
from urllib.request import urlopen


PACKAGES = (
    ('katex', '0.15.2', 'dist/katex.min.css', '6267c706f9e7c1301b9bbd38d7bc5abd8b7da4398dba05c67733687b3da8c7d1'),
    ('jupyter-matplotlib', '0.11.3', 'css/mpl_widget.css', '753d841d4bf7278c37877767eab8b5fec8616891e224a7568fac4a1d5fb46ac2'),
)


def extract(archive, member, destination):
    with archive.extractfile(member) as contents:
        destination.write_bytes(contents.read())


def main():
    project = Path(__file__).resolve().parents[1]
    output = project / '_build' / 'html'
    cache = project / '.cache' / 'book-styles'
    cache.mkdir(parents=True, exist_ok=True)
    base = os.environ.get('BASE_URL', '').rstrip('/')
    replacements = {}
    tooltip_script = f'<script defer src="{escape(base, quote=True)}/sidebar-tooltip.js"></script>'
    copyfile(project / 'assets' / 'sidebar-tooltip.js', output / 'sidebar-tooltip.js')

    for package, version, stylesheet, checksum in PACKAGES:
        filename = f'{package}-{version}.tgz'
        package_file = cache / filename
        if not package_file.is_file():
            with urlopen(f'https://registry.npmjs.org/{package}/-/{filename}', timeout=60) as response:
                package_file.write_bytes(response.read())
        if sha256(package_file.read_bytes()).hexdigest() != checksum:
            raise ValueError(f'Unexpected checksum for {filename}')

        directory = output / 'vendor' / package
        directory.mkdir(parents=True, exist_ok=True)
        css = Path(stylesheet).name
        with tarfile.open(package_file, 'r:gz') as archive:
            extract(archive, f'package/{stylesheet}', directory / css)
            extract(archive, 'package/LICENSE', directory / 'LICENSE')
            for member in archive:
                if member.isfile() and member.name.startswith('package/dist/fonts/'):
                    fonts = directory / 'fonts'
                    fonts.mkdir(exist_ok=True)
                    extract(archive, member, fonts / Path(member.name).name)

        replacements[f'https://cdn.jsdelivr.net/npm/{package}@{version}/{stylesheet}'] = (
            f'{base}/vendor/{package}/{css}'
        )

    # The book can load styles from its initial HTML or on client-side navigation.
    for path in (*output.rglob('*.html'), *(output / '_assets').glob('*.js')):
        original = path.read_text(encoding='utf-8')
        localized = original
        for old, new in replacements.items():
            localized = localized.replace(old, new)
        if path.suffix == '.html' and '<nav aria-label="Table of Contents"' in localized:
            if tooltip_script not in localized:
                localized = localized.replace('</head>', f'{tooltip_script}</head>', 1)
        if localized != original:
            path.write_text(localized, encoding='utf-8')


if __name__ == '__main__':
    main()
