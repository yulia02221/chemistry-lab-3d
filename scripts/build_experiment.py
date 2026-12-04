#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 ChemLab 3D 引擎与某个实验合成为一个自包含的 HTML 文件（单文件、可离线双击打开）。

用法：
    python build_experiment.py <实验目录或 experiment.js> [--out 输出.html] [--title 标题] [--subtitle 副标题]

示例：
    python build_experiment.py assets/experiments/chlorine --out dist/chlorine.html

实验目录内含 experiment.js（必需）与 meta.json（可选：{"title": "...", "subtitle": "..."}）。
输出默认写到 <实验目录>/dist/<实验名>.html。
"""
import argparse
import json
import pathlib
import sys

SKILL = pathlib.Path(__file__).resolve().parent.parent
ASSETS = SKILL / "assets"


def read(p: pathlib.Path) -> str:
    return p.read_text(encoding="utf-8")


def safe_inline(js: str) -> str:
    """内联脚本里不能出现 </script 与 <!--，否则 HTML 解析器会提前结束脚本。"""
    return js.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def html_escape(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build(exp: pathlib.Path, out: pathlib.Path, title: str, subtitle: str) -> None:
    shell = read(ASSETS / "template" / "shell.html")
    css = read(ASSETS / "template" / "style.css")
    three = read(ASSETS / "vendor" / "three.iife.min.js")
    engine_files = sorted((ASSETS / "engine").glob("*.js"))
    if not engine_files:
        sys.exit("找不到引擎文件：assets/engine/*.js")
    engine = "\n".join("/* ---- %s ---- */\n%s" % (p.name, read(p)) for p in engine_files)

    if exp.is_dir():
        meta = {}
        meta_path = exp / "meta.json"
        if meta_path.exists():
            meta = json.loads(read(meta_path))
        title = title or meta.get("title") or exp.name
        subtitle = subtitle or meta.get("subtitle", "")
        exp_js = read(exp / "experiment.js")
        name = exp.name
    else:
        title = title or exp.stem
        exp_js = read(exp)
        name = exp.stem

    for label, code in (("three", three), ("engine", engine), ("experiment", exp_js)):
        for bad in ("</script", "<!--"):
            if bad in code:
                print("提示：%s 代码中含有 %r，已做转义" % (label, bad))

    html = shell.replace("{{TITLE}}", html_escape(title)).replace("{{SUBTITLE}}", html_escape(subtitle))
    html = html.replace("/*__CSS__*/", css)
    html = html.replace("/*__THREE__*/", safe_inline(three))
    html = html.replace("/*__ENGINE__*/", safe_inline(engine))
    html = html.replace("/*__EXPERIMENT__*/", safe_inline(exp_js))

    for marker in ("/*__CSS__*/", "/*__THREE__*/", "/*__ENGINE__*/", "/*__EXPERIMENT__*/", "{{TITLE}}"):
        if marker in html:
            sys.exit("模板占位符未被替换：%s" % marker)

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print("已生成 %s（%.1f KB，引擎 %d 个文件）" % (out, out.stat().st_size / 1024, len(engine_files)))


def main() -> None:
    ap = argparse.ArgumentParser(description="构建自包含的 3D 化学实验 HTML")
    ap.add_argument("experiment", help="实验目录或 experiment.js 路径")
    ap.add_argument("--out", help="输出 HTML 路径")
    ap.add_argument("--title", default="", help="页面标题（默认取 meta.json）")
    ap.add_argument("--subtitle", default="", help="副标题（默认取 meta.json）")
    args = ap.parse_args()
    exp = pathlib.Path(args.experiment).resolve()
    if not exp.exists():
        sys.exit("路径不存在：%s" % exp)
    out = pathlib.Path(args.out).resolve() if args.out else (exp if exp.is_dir() else exp.parent) / "dist" / ((exp.name if exp.is_dir() else exp.stem) + ".html")
    build(exp, out, args.title, args.subtitle)


if __name__ == "__main__":
    main()
