"""Builds one self-contained file: dist/Shah_Investments_Client_Master.html
Run:  python3 build.py
"""
import pathlib, re

root = pathlib.Path(__file__).parent
html = (root / "src/index.html").read_text(encoding="utf-8")

def inline(m):
    src = m.group(1)
    path = (root / "src" / src).resolve()
    code = path.read_text(encoding="utf-8").replace("</script", "<\\/script")
    return "<script>\n" + code + "\n</script>"

out = re.sub(r'<script src="([^"]+)"></script>', inline, html)
dist = root / "dist"
dist.mkdir(exist_ok=True)
(dist / "Shah_Investments_Client_Master.html").write_text(out, encoding="utf-8")
print("Built", dist / "Shah_Investments_Client_Master.html", f"{len(out)//1024} KB")
