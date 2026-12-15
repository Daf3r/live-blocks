"""Regenera los cuatro PDF de los talleres. Uso: python3 docs/print/materiales.py DIRECTORIO."""

import json
import re
import subprocess
import sys
from pathlib import Path

import fitz
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics as m
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

if len(sys.argv) != 2:
    sys.exit(__doc__)
path = Path(sys.argv[1])
path.mkdir(exist_ok=True, parents=True)
data = json.loads(subprocess.check_output(["node", Path(__file__).with_name("data.mjs")]))
for f, name in [("B", "Sans-Bold"), ("R", "Sans-Regular"), ("M", "Mono-Bold")]:
    font = "Liberation" + name + ".ttf"
    fonts = Path("/usr/share/fonts/truetype")
    m.registerFont(TTFont(f, str(next(fonts.glob("liberation*/" + font), font))))
W, H = A4
ink = "#171621"
muted = "#575869"
orange = "#9A4800"
purple = "#6747a8"


def tx(x, y, s, size=11, f="R", col=ink, end=False):
    c.setFont(f, size)
    c.setFillColor(HexColor(col))
    if end:
        c.drawRightString(x, H - y, s)
    else:
        c.drawString(x, H - y, s)


def line(x, y, width, color="#d6d5df"):
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(0.65)
    c.line(x, H - y, x + width, H - y)


def para(x, y, s, w=510, size=11, spacing=14, f="R", col=ink):
    for ln in simpleSplit(s, f, size, w):
        tx(x, y, ln, size, f, col)
        y += spacing
    return y


def go(x, y, w, h, url):
    c.linkURL(url, (x, H - y - h, x + w, H - y), relative=0, thickness=0)


def qr(sheet):
    for r, row in enumerate(sheet["qr"]):
        for j, on in enumerate(row):
            if on:
                c.rect(482 + j * 2, H - 56 - r * 2, 2.04, 2.04, stroke=0, fill=1)
    go(475, 47, 88, 107, sheet["url"])


def base(i, heading):
    for j, cl in enumerate(["#ff9516", "#ffd27b", "#a336ae", "#ffb342"]):
        c.setFillColor(HexColor(cl))
        c.rect(38 + j % 2 * 8, H - 27 - j // 2 * 8, 7, 7, stroke=0, fill=1)
    tx(61, 32, "LIVE·BLOCKS", 12, "B")
    tx(557, 32, heading, 9.2, "M", muted, True)
    line(38, 43, 519)
    line(38, 796, 519)
    tx(38, 815, "live-blocks.polarzero.dev", 10, "M", orange)
    go(
        38,
        800,
        180,
        21,
        "https://live-blocks.polarzero.dev/?learn=guide&lang=" + lang
        if teacher or i > 12
        else data["lessons"][i - 1]["sheets"][n]["url"] + "#practice-30-try",
    )
    tx(557, 815, f"{i:02d} / {32 if teacher else 18:02d}", 10, "M", muted, True)


def L(es, en):
    return en if n else es


# Una franja de trabajo junto a las fichas. Primero se proyecta la cara
# del estudiante. Las respuestas coloreadas solo aparecen en la guía.
visual = {"bitcoin", "fees", "traffic", "chain", "lightning"}


def extra(id, teacher):
    if id not in visual:
        return
    line(38, 731, 519)

    def box(x, width, label, answer=False):
        c.setStrokeColor(HexColor("#9798ab"))
        c.setLineWidth(0.85)
        c.roundRect(x, H - 784, width, 23, 3, stroke=1, fill=0)
        tx(x + (width - m.stringWidth(label, "M", 11)) / 2, 776, label, 11, "M", purple if answer else ink)

    if id == "bitcoin":
        tx(
            38,
            747,
            L(
                "De sats a BTC. Escribe los sats desde la derecha y completa con ceros a la izquierda.",
                "Sats to BTC. Write the sats from the right. Fill the empty places on the left with zeros.",
            ),
            10.7,
            "B",
        )
        tx(38, 776, L("100.000 sats  =  0,", "100,000 sats  =  0."), 12, "M", orange)
        for pos, digit in enumerate("00100000"):
            box(181 + pos * 28, 24, digit if teacher else "", True)
        tx(410, 776, "BTC", 11, "M")
        if teacher:
            tx(443, 776, L("= 0,001 BTC", "= 0.001 BTC"), 11, "M", purple)
    if id == "fees":
        tx(
            38,
            747,
            L(
                "¿Quién puede gastar cada salida del pago de 20 fichas? Escribe Ana o Leo junto a cada una.",
                "Who can spend each output of the 20-token payment? Write Ana or Leo next to each one.",
            ),
            10.7,
            "B",
        )
        for x, label, name in [
            (38, L("Cobro de 15", "Payment of 15"), "Leo"),
            (309, L("Cambio de 3", "Change of 3"), "Ana"),
        ]:
            tx(x, 776, label, 11, "M", orange)
            box(x + 105, 129, name if teacher else "", True)
    if id == "traffic":
        tx(
            38,
            747,
            L(
                "Espacio del bloque. Cada casilla ocupa 100 vB. Marca dónde empieza y acaba cada pago.",
                "Block space. Each box takes 100 vB. Mark the beginning and end of each payment.",
            ),
            10.7,
            "B",
        )
        for x, w in [(38, 4), (309, 2)]:
            tx(x, 776, ("1 x 400 vB" if w == 4 else "2 x 200 vB"), 10.5, "M", orange)
            for i in range(4):
                box(x + 79 + 39 * i, 36, ("A" if i < w else "B") if teacher else "", True)
    if id == "chain":
        tx(
            38,
            747,
            L(
                "45/60 min · ¿Cuántos segundos hay entre las dos marcas del mismo día? ¿Qué puedes deducir?",
                "45/60 min · How many seconds separate these times on the same day? What can you infer?",
            ),
            10.5,
            "B",
        )
        box(38, 145, "19:23:23 UTC")
        box(194, 145, "19:23:43 UTC")
        box(350, 80, "20 s" if teacher else "", True)
        tx(438, 776, L("Diferencia", "Difference"), 10, "B", purple)
    if id == "lightning":
        tx(
            38,
            747,
            L(
                "Ana intenta enviar 3 fichas. Explica qué sabes mientras el pago sigue pendiente.",
                "Ana tries to send 3 tokens. Explain what you know while the payment is pending.",
            ),
            10.7,
            "B",
        )
        box(38, 79, "Ana")
        tx(131, 776, L("hasta 5  →", "up to 5  →"), 11, "M", purple)
        box(218, 79, "Leo")
        tx(312, 776, L("hasta 2  →", "up to 2  →"), 11, "M", purple)
        box(397, 79, "Sol")


def assessments(teacher):
    first = 26 if teacher else 13
    heading = (
        L("EVALUACIÓN LIBRE", "OPEN ASSESSMENT")
        + "   /   "
        + (L("DOCENTE", "TEACHER") if teacher else L("GRUPO", "STUDENT"))
    )
    for k in range(6):
        base(first + k, heading)
        c.bookmarkPage("case" + str(k))
        for offset in range(2):
            i = 2 * k + offset
            lesson = data["lessons"][i]
            case = lesson["review"][n]
            top = 67 + 373 * offset
            if offset:
                line(38, top - 23, 519)
            c.addOutlineEntry(f"{i + 1:02d} · " + case["title"], "case" + str(k))
            tx(38, top, f"{i + 1:02d}   /   " + lesson["title"][n].upper(), 10, "M", purple)
            tx(38, top + 26, case["title"], 18, "B")
            y = para(38, top + 48, case["story"], 515, 11.7, 15) + 10
            for j, (question, reason) in enumerate(case["steps"]):
                tx(38, y, str(j + 1), 12, "M", orange)
                y = para(58, y, question, 493, 11.6, 15, "B")
                if teacher:
                    y = para(58, y + 3, reason, 493, 11.3, 14.4, "R", muted) + 12
                else:
                    line(58, y + 7, 497, "#aaaaba")
                    line(58, y + 31, 497, "#aaaaba")
                    y += 53
            assert y <= top + (352 if teacher else 343), (i, lang, y, top)
            if not teacher:
                tx(
                    38,
                    top + 337,
                    L(
                        "Explica tus respuestas con tus propias palabras. Usa solo datos inventados.",
                        "Explain your answers in your own words. Use made-up information only.",
                    ),
                    10,
                    "R",
                    muted,
                )
        c.showPage()


def pilot():
    base(32, L("OBSERVACIÓN   /   DOCENTE", "OBSERVATION   /   TEACHER"))
    c.bookmarkPage("pilot")
    c.addOutlineEntry(L("Prueba piloto", "Pilot session"), "pilot")
    tx(38, 85, L("¿Qué pudo explicar sin ayuda?", "What could they explain unaided?"), 24, "B")
    para(
        38,
        111,
        L(
            "Reserva 15 minutos con alguien que empieza. Usa la simulación y una copia por persona. No anotes nombres, identificadores ni datos reales de carteras. No muestres las soluciones al principio.",
            "Allow 15 minutes with a beginner. Use the simulation and one copy per person. Do not record names, identifiers or real wallet data. Keep solutions hidden at first.",
        ),
        512,
        11.4,
        15,
        "R",
        muted,
    )
    rows = [
        (
            2,
            L(
                "Pide que abra el mapa y cuente cómo viaja un pago.",
                "Ask them to open the map and describe a payment’s journey.",
            ),
        ),
        (
            5,
            L(
                "Entrega «La cartera de la feria» de la página 13 de las fichas. Pide que piense en voz alta. Si ya conoce el caso, usa 75.000 sats y una compra distinta.",
                "Give them “The fair wallet” from worksheet page 13. Ask them to think aloud. If they know it, try 75,000 sats and a different purchase.",
            ),
        ),
        (
            3,
            L(
                "En Comisiones, compara el pago con cambio y sin cambio. Pide que señale qué puede gastar Ana y por qué.",
                "In Fees compare the payments with and without change. Ask what Ana can spend and why.",
            ),
        ),
        (
            3,
            L(
                "En Lightning, detente en «Pendiente». ¿Qué sabe Sol? Compara los dos intentos después de resolverlos.",
                "In Lightning, pause at “Pending”. What does Sol know? Compare both attempts after resolution.",
            ),
        ),
        (
            2,
            L(
                "¿Qué dibujo ayudó? ¿Qué palabra cambiarías? Repite el punto difícil con otro ejemplo.",
                "Which image helped? Which word would they change? Repeat the tricky point with a new example.",
            ),
        ),
    ]
    for j, (time, task) in enumerate(rows):
        y = 175 + 46 * j
        tx(38, y, str(time) + " min", 10.5, "M", orange)
        assert para(98, y, task, 455, 11, 13.4) <= y + 42
    tx(38, 416, L("Registro sin nombres", "Anonymous notes"), 17, "B")
    para(
        38,
        439,
        L(
            "Marca S si justificó sin ayuda, P si hizo falta una pista y R si conviene repasar. Anota el tiempo real y una frase que explique la duda. Una letra acertada sin razonamiento no basta.",
            "Mark U for unaided reasoning, H if a hint helped or R for review. Record actual time and a phrase that captures the difficulty. A correct guess alone is insufficient.",
        ),
        513,
        11,
        14,
        "R",
        muted,
    )
    for x, s in [
        (38, L("IDEA", "CONCEPT")),
        (205, L("S / P / R", "U / H / R")),
        (294, L("TIEMPO", "TIME")),
        (370, L("OBSERVACIÓN", "OBSERVATION")),
    ]:
        tx(x, 495, s, 10, "M", purple)
    for j, txt in enumerate(
        L(
            [
                "Viaje de P",
                "Conversión a BTC",
                "Permiso de firma",
                "Confirmación",
                "Cambio y CPFP",
                "Pago pendiente",
            ],
            [
                "Payment journey",
                "Conversion to BTC",
                "Signing authority",
                "Confirmation",
                "Change and CPFP",
                "Pending payment",
            ],
        )
    ):
        y = 504 + j * 39
        line(38, y, 518)
        tx(38, y + 24, txt, 11, "B")
    line(38, 738, 518)
    para(
        38,
        760,
        L(
            "Consulta las respuestas desde la página 26 de esta guía. Para la variante, 75.000 sats equivalen a 0,00075 BTC. Si hubo dudas, vuelve a explicar la idea y prueba con otro caso.",
            "See the answers from page 26 of this guide. For the variant, 75,000 sats equals 0.00075 BTC. If needed, explain again and try another case.",
        ),
        512,
        10.6,
        13,
        "R",
        muted,
    )
    c.showPage()


teacher = True
for n, lang in enumerate(["es", "en"]):
    fn = str(path / ("talleres-" + lang + ".pdf"))
    c = Canvas(fn, pagesize=A4, pageCompression=1, invariant=1)
    c.setAuthor("Live·Blocks")
    title = L("12 talleres de Bitcoin", "12 Bitcoin workshops")
    c.setTitle(title)
    base(1, L("CENTRO EDUCATIVO   /   GUÍA DOCENTE", "LEARNING CENTER   /   TEACHER GUIDE"))
    tx(38, 95, title, 34, "B")
    para(
        38,
        124,
        L(
            "Cada taller incluye un guion, un QR y 11 prácticas resueltas. En la página 26 empiezan los casos de evaluación libre con respuestas. En la 32 puedes registrar una prueba piloto.",
            "Each workshop includes a script, a QR code and 11 activities with answers. Open assessments with model answers start on page 26. Find the pilot session on page 32.",
        ),
        512,
        12,
        16,
    )
    for i, d in enumerate(data["lessons"]):
        y = 194 + i * 27 + (i // 4) * 30
        if i % 4 == 0:
            tx(
                38,
                y - 21,
                L(
                    ["PRIMEROS PASOS", "MEMPOOL Y COMISIONES", "BLOQUES Y APLICACIONES"][i // 4],
                    ["FIRST STEPS", "MEMPOOL AND FEES", "BLOCKS AND APPLICATIONS"][i // 4],
                ),
                10,
                "M",
                purple,
            )
        tx(38, y, f"{i + 1:02d}", 11, "M", orange)
        tx(72, y, d["title"][n], 12, "B")
        tx(556, y, str(i + 2), 11, "M", muted, True)
        c.linkRect("", str(i + 1), (36, H - y - 6, 557, H - y + 17), relative=0, thickness=0)
        line(38, y + 8, 517)
    tx(38, 606, L("Organiza tu clase", "Plan your session"), 17, "B")
    for j, (duration, label) in enumerate(
        [
            (
                30,
                L(
                    "Dedica 6 min a los tres primeros pasos, 8 a explicar, 5 al laboratorio, 7 al trabajo en parejas y 4 al cierre.",
                    "Allow 6 min for the first three steps, 8 to explain, 5 for the lab, 7 for pair work and 4 for review.",
                ),
            ),
            (
                45,
                L(
                    "Añade un segundo experimento de 15 min antes del cierre.",
                    "Add a 15-minute follow-up experiment before the exit question.",
                ),
            ),
            (
                60,
                L(
                    "Suma 15 min de debate. Dedica 7 a comparar el caso por equipos, 4 a defender una propuesta y 4 a probarla con otra condición.",
                    "Add 15 minutes of discussion. Allow 7 to compare the case in teams, 4 to defend a proposal and 4 to test a changed condition.",
                ),
            ),
        ]
    ):
        tx(38, 636 + 31 * j, str(duration) + " min", 11, "B", orange)
        para(100, 636 + 31 * j, label, 451, 10.6, 13)
    para(
        38,
        750,
        L(
            "Usa papel, fichas y una pantalla compartida. Trabaja con ejemplos ficticios. No pidas claves, datos personales ni dinero. Los tiempos incluyen conversación y son orientativos.",
            "Use paper, tokens and a shared screen. Work with fictional examples. Never ask for keys, personal data or money. Times include discussion and are estimates.",
        ),
        509,
        10.6,
        14,
        "R",
        muted,
    )
    c.showPage()
    for j, d in enumerate(data["lessons"]):
        c.bookmarkPage(str(j + 1))
        c.addOutlineEntry(d["title"][n], str(j + 1))
        base(j + 2, L("TALLER ", "WORKSHOP ") + f"{j + 1:02d}" + "   /   30 · 45 · 60 MIN")
        fs = min(24, 415 * 24 / m.stringWidth(d["title"][n], "B", 24))
        tx(38, 83, d["title"][n], fs, "B")
        y = para(38, 108, d["goal"][n], 410, 11.5, 14.4, "R", muted)
        assert y < 154, (j, y)
        c.setFillColor(HexColor("#101019"))
        qr(d["sheets"][n])
        tx(486, 143, L("Abrir guion", "Open script"), 9, "B", orange)
        go(38, 54, 418, 88, d["sheets"][n]["url"])
        line(38, 155, 518)
        sections = [
            ("definition", 2, d["question"][n]),
            ("example", 2, d["exampleTitle"][n]),
            ("try", 2, d["tryTitle"][n]),
            ("concept", 8, L("Explicación", "Explain")),
            ("demonstrate", 5, L("Laboratorio", "Lab")),
            ("pair", 7, L("En parejas", "In pairs")),
            (
                "extend",
                15,
                L(
                    "Segundo experimento · sesiones de 45 y 60 min",
                    "Second experiment · 45 and 60 minute sessions",
                ),
            ),
            ("discuss", 15, L("Debate · sesiones de 60 min", "Discussion · 60 minute sessions")),
            ("exit", 4, L("Cierre", "Exit question")),
        ]

        def body(size, paint, sections=sections, d=d, n=n):
            y = 176
            for name, minutes, head in sections:
                if name in data["minutes"]:
                    assert minutes == data["minutes"][name]
                if paint:
                    tx(38, y, str(minutes) + " min", 10, "M", purple if name in ["extend", "discuss"] else orange)
                    tx(98, y, head, 11.8, "B", purple if name in ["extend", "discuss"] else ink)
                y += 15
                for txt in [d[name][n]] + ([d["answer"][n]] if name == "exit" else []):
                    for ln in simpleSplit(txt, "R", size, 457):
                        if paint:
                            tx(98, y, ln, size, "R", ink if txt != d["answer"][n] else purple)
                        y += size * 1.22
                    y += 2
                y += 5
            return y

        size = 11.3
        while body(size, False) > 701:
            size -= 0.1
        print(lang, j + 1, round(size, 2), int(body(size, True)))
        assert size >= 8.4
        line(38, 700, 519)
        tx(38, 717, L("PISTA", "HINT"), 10, "M", purple)
        para(98, 716, d["simple"][n], 460, 9.9, 12, "R", ink)
        tx(38, 750, L("FUENTES", "SOURCES"), 9, "M", muted)
        for ix, k in enumerate(d["sources"]):
            name, language, url = data["readings"][k]
            x = 98 + ix % 2 * 231
            y = 750 + ix // 2 * 18
            label = name + " · " + language.upper()
            tx(x, y, label, min(9.5, 222 * 9.5 / m.stringWidth(label, "R", 9.5)), "R", orange)
            go(x, y - 10, 224, 14, url)
        tx(308, 815, L("Ver prácticas", "See activities") + "   /   " + str(j + 14), 10, "B", purple)
        c.linkRect("", "cards" + str(j), (300, H - 823, 472, H - 799), relative=0, thickness=0)
        c.showPage()
    for j, d in enumerate(data["lessons"]):
        c.bookmarkPage("cards" + str(j))
        c.addOutlineEntry(L("Prácticas · ", "Activities · ") + d["title"][n], "cards" + str(j))
        base(j + 14, L("FICHAS DE CLASE   /   DOCENTE", "CLASSROOM TILES   /   TEACHER") + f"   {j + 1:02d}")
        fs = min(21, 515 * 21 / m.stringWidth(d["title"][n], "B", 21))
        tx(38, 74, d["title"][n], fs, "B")
        para(
            38,
            94,
            L(
                "Proyecta las fichas o escribe A, B, C y D en papel. Lee el reto y pide una razón antes de comprobar. En morado, preguntas para continuar la conversación.",
                "Project the tiles or write A, B, C and D on paper. Read the task and ask for a reason before checking. Use the questions in purple to continue the discussion.",
            ),
            512,
            10.5,
            13,
            "R",
            muted,
        )
        tx(38, 128, L("CLASE", "PLAN"), 9, "M", orange)
        tx(104, 128, L("RETO Y FICHAS EN ORDEN A, B, C, D", "TASK AND TILES IN A, B, C, D ORDER"), 9, "M", muted)
        tx(557, 128, L("SOLUCIÓN", "KEY"), 9, "M", orange, True)

        def render_cards(size, paint, gap=0, d=d, n=n):
            y = 136
            for a in d["activities"][n]:
                if paint:
                    line(38, y, 519)
                y += size + 4
                category = a["field"]
                label = "45/60" if category == "extend" else "60" if category == "discuss" else L("Todas", "All")
                dur = str(a["to"] - a["from"]) + " min"
                if paint:
                    tx(38, y, label, 9.4, "B", purple if category in ["extend", "discuss"] else orange)
                    tx(38, y + 13, dur, 9.1, "M", muted)
                    label_size = min(
                        size + 0.7, 328 * (size + 0.7) / m.stringWidth(a["question"], "B", size + 0.7)
                    )
                    tx(104, y, a["question"], label_size, "B")
                    sol = a["solution"]
                    tx(557, y, sol, min(10.3, 112 * 10.3 / m.stringWidth(sol, "B", 10.3)), "B", orange, True)
                y += 1
                tiles = "  |  ".join(
                    (text if text.startswith(chr(65 + h) + " · ") else chr(65 + h) + ") " + text)
                    for h, text in enumerate(a["items"])
                )
                for txt, style, color in [
                    (a["lead"], "R", ink),
                    (tiles, "B", muted),
                    (a.get("reflect"), "R", purple),
                ]:
                    if not txt:
                        continue
                    point = min(size, 450 * size / m.stringWidth(txt, style, size)) if txt == tiles else size
                    if point < 8.9:
                        point = size
                    for ln in simpleSplit(txt, style, point, 452):
                        y += size * 1.2
                        if paint:
                            tx(104, y, ln, point, style, color)
                y += 5 + gap
            return y

        sz = 10.6
        bottom = 725 if d["id"] in visual else 786
        while render_cards(sz, False) > bottom:
            sz -= 0.1
        assert sz >= 9.0, (lang, j, sz)
        y = render_cards(sz, True, (bottom - render_cards(sz, False)) / 11)
        extra(d["id"], teacher)
        print("cards", lang, j + 1, round(sz, 2), int(y))
        tx(308, 815, L("Volver al guion", "Back to script") + "   /   " + str(j + 2), 10, "B", purple)
        c.linkRect("", str(j + 1), (300, H - 823, 472, H - 799), relative=0, thickness=0)
        c.showPage()
    assessments(teacher)
    pilot()
    c.save()
    doc = fitz.open(fn)
    assert len(doc) == 32 and sum(len(p.get_links()) for p in doc) >= 85

teacher = False
for n, lang in enumerate(["es", "en"]):
    fn = str(path / ("fichas-" + lang + ".pdf"))
    c = Canvas(fn, pagesize=A4, pageCompression=1, invariant=1)
    c.setAuthor("Live·Blocks")
    c.setTitle(L("Bitcoin en clase · Hojas de práctica", "Bitcoin in class · Worksheets"))
    for j, d in enumerate(data["lessons"]):
        c.bookmarkPage(str(j + 1))
        c.addOutlineEntry(d["title"][n], str(j + 1))
        base(j + 1, L("HOJA DE PRÁCTICA   /   TALLER ", "PRACTICE SHEET   /   WORKSHOP ") + f"{j + 1:02d}")
        tx(38, 73, d["title"][n], 21, "B")
        para(
            38,
            93,
            L(
                "Escribe las letras que elijas en «Mi respuesta». Si el reto pide ordenar, escribe las letras en ese orden. Usa solo datos inventados. Elige tu plan de clase. Los casos sin opciones empiezan en la página 13.",
                "Write the letters you pick under “My answer”. For a sequence, write the letters in order. Only use made-up data. Follow your class plan. Open questions start on page 13.",
            ),
            514,
            10.3,
            13,
            "R",
            muted,
        )
        tx(38, 129, L("PLAN", "PLAN"), 9, "M", purple)
        tx(80, 129, L("RETO    /    FICHAS A, B, C, D", "TASK    /    TILES A, B, C, D"), 9, "M", muted)
        tx(456, 129, L("MI RESPUESTA", "MY ANSWER"), 9, "M", orange)

        def render(size, paint, gap=0, d=d, n=n):
            y = 137
            for a in d["activities"][n]:
                y0 = y
                if paint:
                    line(38, y, 519)
                y += size + 3
                category = a["field"]
                label = "45/60" if category == "extend" else "60" if category == "discuss" else L("Todos", "All")
                if paint:
                    tx(38, y, label, 9.4, "B", purple if category in ["extend", "discuss"] else orange)
                    label_size = min(
                        size + 0.6, 363 * (size + 0.6) / m.stringWidth(a["question"], "B", size + 0.6)
                    )
                    tx(80, y, a["question"], label_size, "B")
                pieces = [
                    (text if text.startswith(chr(65 + h) + " · ") else chr(65 + h) + ") " + text)
                    for h, text in enumerate(a["items"])
                ]
                tiles = "  |  ".join(pieces)
                for txt, style, color in [(a["lead"], "R", ink), (tiles, "B", muted)]:
                    point = min(size, 361 * size / m.stringWidth(txt, style, size)) if txt == tiles else size
                    if txt == tiles and point < 9.1 and m.stringWidth(txt, style, size) > 364:
                        point = size
                        txt = "  |  ".join(pieces[:2]) + "\n" + "  |  ".join(pieces[2:])
                    for ln in simpleSplit(txt, style, point, 364):
                        y += size * 1.17
                        if paint:
                            tx(80, y, ln, point, style, color)
                y += 4 + gap
                if paint:
                    line(456, y0 + 21, 100, "#9fa0ac")
                    if y - y0 > 46:
                        line(456, y0 + 40, 100, "#c7c8d2")
            return y

        sz = 10.5
        bottom = 725 if d["id"] in visual else 786
        while render(sz, False) > bottom:
            sz -= 0.1
        assert sz >= 9.0, (lang, j, sz)
        y = render(sz, True, (bottom - render(sz, False)) / 11)
        extra(d["id"], teacher)
        tx(250, 815, L("Practicar en la pizarra", "Practice on the board"), 10, "B", purple)
        go(
            243,
            800,
            200,
            21,
            d["sheets"][n]["url"] + "#practice-30-try",
        )
        print("worksheet", lang, j + 1, round(sz, 2), int(y))
        c.showPage()
    assessments(teacher)
    c.save()
    doc = fitz.open(fn)
    assert len(doc) == 18
    for page in list(doc)[12:]:
        assert all("?learn=guide&lang=" + lang in a["uri"] for a in page.get_links())
    for idx, page in enumerate(list(doc)[:12]):
        assert data["lessons"][idx]["title"][n] in page.get_text()
        assert len(page.get_links()) == 2
        expected = data["lessons"][idx]["sheets"][n]["url"] + "#practice-30-try"
        assert all(a["uri"] == expected for a in page.get_links())
        assert all(0 <= r[0] and r[2] < 562 for r in page.get_text("words"))

d = data["lessons"]


def clean(v):
    return re.sub(r"\s+", "", v)


for n, lang in enumerate(("es", "en")):
    student = fitz.open(path / ("fichas-" + lang + ".pdf"))
    teacher = fitz.open(path / ("talleres-" + lang + ".pdf"))
    for j, lesson in enumerate(d):
        case = lesson["review"][n]
        teacherCase = clean(teacher[25 + j // 2].get_text())
        studentCase = clean(student[12 + j // 2].get_text())
        for q, a in case["steps"]:
            assert clean(q) in studentCase and clean(q) in teacherCase
            assert clean(a) in teacherCase and clean(a) not in studentCase
        ref = clean(teacher[j + 13].get_text())
        guide = clean(teacher[j + 1].get_text())
        printout = clean(student[j].get_text())
        for f in [
            "definition",
            "example",
            "try",
            "concept",
            "demonstrate",
            "pair",
            "extend",
            "discuss",
            "exit",
            "answer",
        ]:
            assert clean(lesson[f][n]) in guide, (j + 1, f)
        for a in lesson["activities"][n]:
            for v in [a["lead"], a["question"], *a["items"]]:
                assert clean(v) in ref and clean(v) in printout, (j + 1, a["key"], v[:31])
            for v in [a["solution"], a.get("reflect", "")]:
                if v:
                    assert clean(v) in ref, (j + 1, a["key"], v[:31])
    for doc in [student, teacher]:
        out = [
            (j + 1, t[:16])
            for j, p in enumerate(doc)
            for x, y, w, h, t, *_ in p.get_text("words")
            if x < 25 or y < 5 or w > 575 or h > 835
        ]
        assert not out, out[:3]
    print(lang, "50 páginas revisadas, guiones y fichas consistentes")
