from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parents[1]
(root / 'dist').mkdir(exist_ok=True)
with ZipFile(root / 'dist/autopilot-continue.zip', 'w', ZIP_DEFLATED) as archive:
    for path in sorted((root / 'extension').glob('*')):
        archive.write(path, path.name)
    for name in ['README.md', 'docs/PRIVACY.md']:
        archive.write(root / name, name)
print('Created dist/autopilot-continue.zip')
