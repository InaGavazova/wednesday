#!/usr/bin/env python3
"""Zip a signed Wednesday.app the way a Mac expects: symlinks stay symlinks, executables stay executable.

Used by .github/workflows/desktop.yml, which builds the Mac app on Linux:
    python3 scripts/mac-zip.py desktop/release/mac-arm64/Wednesday.app desktop/release/Wednesday-1.0.0-mac-arm64.zip

A symlink copied as a file breaks the signature of the frameworks inside the app, and the Mac then says it is damaged.
"""
import os
import stat
import sys
import zipfile


def add(z: zipfile.ZipFile, full: str, name: str) -> None:
    st = os.lstat(full)
    info = zipfile.ZipInfo(name)
    info.create_system = 3  # Unix: the Mac reads the mode bits below
    info.date_time = (2025, 1, 1, 0, 0, 0)
    info.external_attr = (st.st_mode & 0xFFFF) << 16
    if stat.S_ISLNK(st.st_mode):
        z.writestr(info, os.readlink(full), zipfile.ZIP_STORED)  # the target, as a link
    elif stat.S_ISDIR(st.st_mode):
        info.filename = name.rstrip('/') + '/'
        info.external_attr |= 0x10  # MS-DOS directory flag
        z.writestr(info, b'')
    else:
        with open(full, 'rb') as f:
            z.writestr(info, f.read(), zipfile.ZIP_DEFLATED)


def main(app: str, out: str) -> None:
    app = app.rstrip('/')
    top = os.path.dirname(app)
    tmp = out + '.part'
    with zipfile.ZipFile(tmp, 'w', compresslevel=9) as z:
        add(z, app, os.path.basename(app))
        for root, dirs, files in os.walk(app):  # does not follow symlinks
            for n in sorted(dirs) + sorted(files):
                full = os.path.join(root, n)
                add(z, full, os.path.relpath(full, top))
            dirs[:] = sorted(d for d in dirs if not os.path.islink(os.path.join(root, d)))
    os.replace(tmp, out)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: mac-zip.py path/to/Wednesday.app out.zip')
    main(sys.argv[1], sys.argv[2])
