"""Generates small, valid sample material files so the in-app preview can be
demonstrated before real lecture assets are uploaded.

Run from the project root:  py scripts/make-sample-materials.py

The PDF, PNG and HTML placeholders need nothing but the standard library. The
recording placeholders are real WebM clips, so ffmpeg is used when it is
available: set FFMPEG to its path, or have `ffmpeg` on PATH. Without ffmpeg the
existing recordings are left untouched. The bundled ffmpeg must include the
`lavfi` and `drawtext` inputs and the libvpx-vp9 / libopus encoders.
"""

import html
import os
import shutil
import struct
import subprocess
import zlib

MATERIALS = os.path.join("public", "materials")
# Browsers cannot render .pptx, so decks get a PDF counterpart used only by the
# in-app preview. Documents are already PDFs, so they need no separate preview.
PREVIEWS = os.path.join(MATERIALS, "previews")
# Link materials point at a landing page instead of an external site, so the
# "Visit" action stays demonstrable offline and after deployment.
LINKS = os.path.join(MATERIALS, "links")

DECKS = [
    ("opening-keynote", "Opening keynote", "The next digital decade", 4),
    ("ai-that-works-for-everyone", "AI that works for everyone", "Design principles", 3),
    ("the-sustainable-network", "The sustainable network", "Infrastructure and energy", 3),
    ("designing-trust", "Designing trust in a digital world", "Patterns that hold up", 3),
    ("signals-from-the-future", "Signals from the future", "Five things to watch", 4),
]

DOCS = [
    ("designing-ai-people-can-trust", "Designing AI people can trust", "A short take-home guide", 2),
    ("trust-checklist", "Trust checklist", "One page to apply to your own product", 1),
    ("open-network-lab-guide", "Open network lab guide", "Setup steps and exercises", 3),
    ("founder-playbook", "Founder playbook", "From promising idea to change", 3),
]

RECORDINGS = [
    ("opening-keynote", "Opening keynote", "The next digital decade"),
    ("signals-from-the-future", "Signals from the future", "Five things to watch"),
    ("from-idea-to-impact", "From idea to impact", "Founders on turning ideas into change"),
]

# Browsers play WebM everywhere and it is the only format a stripped ffmpeg
# build can still encode, so recordings live next to the other materials.
RECORDING_EXT = ".webm"

LINK_PAGES = [
    ("reading-list", "Reading list", "Reports and articles referenced during the keynote."),
    ("sustainable-networks-report", "Sustainable networks report", "The long-form report behind the sustainable network session."),
    ("connectivity-demos", "Connectivity demos", "Try the demos again from your own device."),
    ("workshop-toolkit", "Workshop toolkit", "Facilitation tips and extra canvases from the lab."),
]

LINES = [
    "Life is for sharing.",
    "This placeholder was generated for the prototype so the",
    "in-app preview can be tried before real lecture files",
    "are uploaded. Replace it in public/materials/previews.",
]


def esc(text):
    return text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


def content_stream(title, subtitle, page, pages):
    rows = [
        "BT",
        "/F1 26 Tf",
        "72 720 Td",
        "0.886 0 0.455 rg",
        "(%s) Tj" % esc(title),
        "0 -34 Td",
        "/F1 15 Tf",
        "0.1 0.1 0.1 rg",
        "(%s) Tj" % esc(subtitle),
        "0 -46 Td",
        "/F1 11 Tf",
    ]
    for line in LINES:
        rows.append("(%s) Tj" % esc(line))
        rows.append("0 -18 Td")
    rows.append("0 -26 Td")
    rows.append("/F1 11 Tf")
    rows.append("0.6 0.6 0.6 rg")
    rows.append("(Page %d of %d) Tj" % (page, pages))
    rows.append("ET")
    return "\n".join(rows).encode("latin-1")


def build_pdf(path, title, subtitle, pages):
    objects = []

    def add(body):
        objects.append(body)
        return len(objects)

    font_id = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    pages_slot = len(objects)
    objects.append(None)

    kids = []
    for page in range(1, pages + 1):
        compressed = zlib.compress(content_stream(title, subtitle, page, pages))
        content_id = add(
            b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(compressed)
            + compressed
            + b"\nendstream"
        )
        page_id = add(
            (
                "<< /Type /Page /Parent %d 0 R /MediaBox [0 0 595 842] "
                "/Resources << /Font << /F1 %d 0 R >> >> /Contents %d 0 R >>"
                % (pages_slot + 1, font_id, content_id)
            ).encode("latin-1")
        )
        kids.append(page_id)

    objects[pages_slot] = (
        "<< /Type /Pages /Count %d /Kids [%s] >>"
        % (len(kids), " ".join("%d 0 R" % kid for kid in kids))
    ).encode("latin-1")
    catalog_id = add(("<< /Type /Catalog /Pages %d 0 R >>" % (pages_slot + 1)).encode("latin-1"))

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % index + body + b"\nendobj\n"

    xref_at = len(out)
    count = len(objects) + 1
    out += b"xref\n0 %d\n" % count
    out += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        out += b"%010d 00000 n \n" % offset
    out += b"trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (
        count,
        catalog_id,
        xref_at,
    )

    with open(path, "wb") as handle:
        handle.write(bytes(out))


def build_png(path, width, height):
    """A magenta-on-ink cover card, drawn pixel by pixel."""
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            u, v = x / width, y / height
            glow = max(0.0, 1.0 - (((u - 0.78) ** 2 + (v - 0.22) ** 2) ** 0.5) / 0.58)
            r = int(20 + 206 * glow * 0.92)
            g = int(19 + 4 * glow)
            b = int(28 + 132 * glow * 0.92 + 20 * v)
            if 0.10 < u < 0.62 and abs(v - 0.62) < 0.006:
                r, g, b = 226, 0, 116
            if 0.10 < u < 0.46 and abs(v - 0.70) < 0.004:
                r, g, b = 255, 255, 255
            if 0.10 < u < 0.38 and abs(v - 0.755) < 0.004:
                r, g, b = 120, 118, 124
            raw += bytes((min(r, 255), min(g, 255), min(b, 255)))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as handle:
        handle.write(png)


def build_link_page(path, title, description):
    """A standalone landing page, so "Visit" has somewhere real to land."""
    page = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} · Tech Forward</title>
<style>
  :root {{ color-scheme: dark; }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; min-height: 100vh; padding: 8vh 24px;
    background: #14121c; color: #f5f3f8;
    font: 16px/1.6 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    display: grid; place-items: center;
  }}
  main {{ max-width: 620px; }}
  .kicker {{
    margin: 0 0 8px; font-size: 12px; font-weight: 700;
    letter-spacing: .16em; text-transform: uppercase; color: #e20074;
  }}
  h1 {{ margin: 0 0 16px; font-size: clamp(28px, 6vw, 44px); line-height: 1.1; }}
  p {{ margin: 0 0 24px; color: #b9b4c6; }}
  .note {{
    margin: 0; padding: 16px 18px; border-radius: 12px;
    border: 1px solid rgba(226, 0, 116, .35); background: rgba(226, 0, 116, .08);
    font-size: 14px; color: #d9d4e4;
  }}
</style>
</head>
<body>
<main>
  <p class="kicker">Tech Forward · Placeholder</p>
  <h1>{title}</h1>
  <p>{description}</p>
  <p class="note">This placeholder page stands in for the external destination until the real
  one is published. Replace the material's <code>url</code> to point at the live page.</p>
</main>
</body>
</html>
""".format(title=html.escape(title), description=html.escape(description))

    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(page)


def ffmpeg_path():
    """Locate ffmpeg, or None when the video placeholders cannot be produced."""
    override = os.environ.get("FFMPEG")
    if override:
        return override if os.path.isfile(override) else shutil.which(override)
    return shutil.which("ffmpeg")


def build_recording(path, title, subtitle, ffmpeg, font):
    """A short real WebM clip so the video preview branch has something to play."""
    filters = (
        "drawtext=fontfile='{font}':text='{title}':fontcolor=0xF5F3F8:fontsize=44:x=64:y=250"
        ",drawtext=fontfile='{font}':text='{subtitle}':fontcolor=0xE20074:fontsize=26:x=64:y=320"
        ",drawtext=fontfile='{font}':text='Placeholder recording':fontcolor=0x9A94A8:fontsize=18:x=64:y=372"
    ).format(font=font, title=title.replace(":", r"\:"), subtitle=subtitle.replace(":", r"\:"))

    command = [
        ffmpeg, "-y", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=0x14121C:s=1280x720:d=6:r=12",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
        "-vf", filters,
        "-c:v", "libvpx-vp9", "-b:v", "320k", "-pix_fmt", "yuv420p",
        "-c:a", "libopus", "-b:a", "32k", "-ac", "1",
        "-shortest",
        path,
    ]
    subprocess.run(command, check=True)


def main():
    os.makedirs(PREVIEWS, exist_ok=True)
    os.makedirs(LINKS, exist_ok=True)

    for slug, title, subtitle, pages in DECKS:
        build_pdf(os.path.join(PREVIEWS, slug + ".pdf"), title, subtitle, pages)

    for slug, title, subtitle, pages in DOCS:
        build_pdf(os.path.join(MATERIALS, slug + ".pdf"), title, subtitle, pages)

    # One cover image, so the image preview branch is exercised too.
    build_png(os.path.join(PREVIEWS, "co-create-tomorrow.png"), 960, 540)

    for slug, title, description in LINK_PAGES:
        build_link_page(os.path.join(LINKS, slug + ".html"), title, description)

    ffmpeg = ffmpeg_path()
    font = next(
        (path for path in ("C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf") if os.path.isfile(path)),
        None,
    )
    if ffmpeg and font:
        for slug, title, subtitle in RECORDINGS:
            build_recording(
                os.path.join(MATERIALS, slug + RECORDING_EXT), title, subtitle, ffmpeg, font
            )
    else:
        print("ffmpeg not found - skipped recordings. Set FFMPEG to its path to generate them.")

    for folder in (PREVIEWS, LINKS, MATERIALS):
        for name in sorted(os.listdir(folder)):
            path = os.path.join(folder, name)
            if os.path.isfile(path):
                print(os.path.relpath(path, "public"), os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
