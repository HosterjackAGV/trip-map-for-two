"""Icone dell'app da app/icon.svg: 180, 192 e 512 punti."""
import pathlib; from playwright.sync_api import sync_playwright
A = pathlib.Path(__file__).resolve().parents[1] / "app"; svg = (A / "icon.svg").read_text("utf-8")
with sync_playwright() as p:
    b = p.chromium.launch()
    for n in (180, 192, 512): g = b.new_page(viewport={"width": n, "height": n}); g.set_content(f"<style>*{{margin:0}}svg{{display:block;width:{n}px;height:{n}px}}</style>{svg}"); g.screenshot(path=str(A / f"icon-{n}.png")); g.close()
    b.close()
