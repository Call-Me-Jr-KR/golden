"""Build the self-contained Capacitor `www/` bundle from `static/` and `data/`."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
WWW = ROOT / "www"
STATIC = ROOT / "static"
DATA = ROOT / "data"


def build_www() -> None:
    if WWW.exists():
        shutil.rmtree(WWW)
    WWW.mkdir(parents=True, exist_ok=True)

    # 1. Root index.html
    shutil.copy2(STATIC / "index.html", WWW / "index.html")

    # 2. Mirror static/ -> www/static/ so all /static/... paths work identically on iOS & Web
    shutil.copytree(STATIC, WWW / "static")

    # 3. Bundle Set 19 database -> www/data/set19_prismatic_tour.json
    (WWW / "data").mkdir(parents=True, exist_ok=True)
    shutil.copy2(DATA / "set19_prismatic_tour.json", WWW / "data" / "set19_prismatic_tour.json")

    total_files = sum(1 for p in WWW.rglob("*") if p.is_file())
    print(f"Built Capacitor www/ bundle cleanly ({total_files} files ready for iOS .ipa!)")


if __name__ == "__main__":
    build_www()
