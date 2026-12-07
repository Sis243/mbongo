"""Check the native Flutter plugin registry in a compiled APK (Python stdlib).

Usage: python scripts/verify_android_release.py path/to/app.apk --report report.json
This checks DEX class definitions, not string occurrences or build source files.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import zipfile


def uint(data, offset):
    return struct.unpack_from('<I', data, offset)[0]


def uleb(data, offset):
    value = shift = 0
    while True:
        byte = data[offset]
        offset += 1
        value |= (byte & 127) << shift
        if not byte & 128:
            return value, offset
        shift += 7
        if shift > 35:
            raise ValueError('Invalid DEX integer')


def registry_methods(data):
    if data[:4] != b'dex\n':
        raise ValueError('Unexpected DEX format')
    strings = uint(data, 60)
    types = uint(data, 68)
    methods = uint(data, 92)
    count, definitions = struct.unpack_from('<II', data, 96)

    def string(index):
        _, start = uleb(data, uint(data, strings + index * 4))
        return data[start:data.index(0, start)].decode('utf-8', errors='replace')

    for index in range(count):
        definition = definitions + index * 32
        name = string(uint(data, types + uint(data, definition) * 4))
        if name != 'Lio/flutter/plugins/GeneratedPluginRegistrant;':
            continue
        cursor = uint(data, definition + 24)
        if not cursor:
            raise ValueError('Plugin registry has no executable class data')
        sizes = []
        for _ in range(4):
            value, cursor = uleb(data, cursor)
            sizes.append(value)
        for _ in range(sizes[0] + sizes[1]):
            _, cursor = uleb(data, cursor)
            _, cursor = uleb(data, cursor)
        result = {}
        for size in sizes[2:]:
            method_index = 0
            for _ in range(size):
                delta, cursor = uleb(data, cursor)
                method_index += delta
                _, cursor = uleb(data, cursor)
                code, cursor = uleb(data, cursor)
                method_name = string(uint(data, methods + method_index * 8 + 4))
                result[method_name] = uint(data, code + 12) if code else 0
        return result
    return None


def verify(apk):
    with zipfile.ZipFile(apk) as archive:
        assets = {}
        for asset in ['assets/images/mbongo_logo.png', 'assets/images/cadeco_logo.png',
                      'fonts/MaterialIcons-Regular.otf']:
            content = archive.read('assets/flutter_assets/' + asset)
            if len(content) < 100:
                raise ValueError('Missing or empty startup artwork/font: ' + asset)
            assets[asset] = len(content)
        for name in archive.namelist():
            if not name.endswith('.dex'):
                continue
            methods = registry_methods(archive.read(name))
            if methods is not None:
                instructions = methods.get('registerWith', 0)
                if instructions < 100:
                    raise ValueError('Native Flutter plugin registration is absent or incomplete')
                return {'passed': True, 'apk': apk.name, 'sha256': hashlib.file_digest(apk.open('rb'), 'sha256').hexdigest(),
                        'dex': name, 'registry': 'io.flutter.plugins.GeneratedPluginRegistrant',
                        'registerWithCodeUnits': instructions, 'assets': assets}
    raise ValueError('APK is missing the native Flutter plugin registry; do not publish')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('apk', type=Path)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = verify(args.apk)
    if args.report:
        args.report.write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(result))
