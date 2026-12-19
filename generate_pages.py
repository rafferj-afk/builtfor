#!/usr/bin/env python3
"""
generate_pages.py

Generates indexable static HTML pages, methodology reference, robots.txt, and
sitemap.xml directly from index.html (SPORTS_DATA, SOURCES_MAP, ELITE_COMPARISONS,
REGIONAL_SCORES, IRELAND_PLAYBOOKS) so static pages never drift from the app.

Outputs:
  - methodology.html
  - sports/index.html
  - sports/<slug>.html  (one per sport — 77 pages)
  - robots.txt
  - sitemap.xml

Usage:
    python3 generate_pages.py
"""
import html as html_lib
import json
import os
import re
from collections import defaultdict
from datetime import date
from urllib.parse import quote

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
HTML_PATH = os.path.join(BASE_DIR, 'index.html')
SPORTS_DIR = os.path.join(BASE_DIR, 'sports')
SITE_URL = 'https://builtfor.fit'
TODAY = '2026-12-19'


def extract_js_literal(src: str, marker: str, open_ch: str, close_ch: str):
    start = src.index(marker) + len(marker) - 1
    depth = 0
    in_str = None
    esc = False
    i = start
    while i < len(src):
        ch = src[i]
        if in_str:
            if esc:
                esc = False
            elif ch == '\\':
                esc = True
            elif ch == in_str:
                in_str = None
        else:
            if ch in ('"', "'"):
                in_str = ch
            elif ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    return src[start:i + 1]
        i += 1
    raise ValueError(f'Could not extract {marker}')


def load_app_data():
    with open(HTML_PATH, encoding='utf-8') as f:
        src = f.read()

    sports_data = json.loads(extract_js_literal(src, 'const SPORTS_DATA = [', '[', ']'))
    regional_scores = json.loads(extract_js_literal(src, 'const REGIONAL_SCORES = {', '{', '}'))
    elite_comparisons = json.loads(extract_js_literal(src, 'const ELITE_COMPARISONS = {', '{', '}'))
    ireland_playbooks = json.loads(extract_js_literal(src, 'const IRELAND_PLAYBOOKS = {', '{', '}'))

    # Parse SOURCES_MAP entries safely (keys are double-quoted JSON strings)
    sm_raw = extract_js_literal(src, 'const SOURCES_MAP = {', '{', '}')
    sources_map = {}
    for line in sm_raw.splitlines():
        m = re.match(r'^\s*"(S\d+)":\s*\{\s*citation:\s*("(?:\\.|[^"\\])*"),\s*type:\s*("(?:\\.|[^"\\])*"),\s*url:\s*("(?:\\.|[^"\\])*")\s*\},?\s*$', line)
        if m:
            sources_map[m.group(1)] = {
                'citation': json.loads(m.group(2)),
                'type': json.loads(m.group(3)),
                'url': json.loads(m.group(4)),
            }

    return sports_data, regional_scores, elite_comparisons, ireland_playbooks, sources_map


def slugify(name: str) -> str:
    s = name.lower().replace('(', ' ').replace(')', ' ').replace('/', ' ')
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s


def esc(val) -> str:
    return html_lib.escape(str(val or ''), quote=True)


EVIDENCE_LABELS = {
    'meta': ('Meta-analysis / Review', True),
    'pooled': ('Multi-study Pool', True),
    'cohort': ('Peer-reviewed Cohort', False),
    'emerging': ('Emerging Estimate', False),
}

BF_LABELS = {
    'dxa': 'DXA',
    '4c': '4C model',
    'bia': 'BIA',
    'skf': 'Skinfolds (+2% DXA-eq)',
    'est': 'Estimate',
}


SHARED_HEAD_CSS = """
@font-face{font-family:'Anton';src:url('{font_prefix}fonts/anton.woff2') format('woff2');font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:'Archivo';src:url('{font_prefix}fonts/archivo.woff2') format('woff2');font-weight:400 900;font-style:normal;font-display:swap}
@font-face{font-family:'JetBrains Mono';src:url('{font_prefix}fonts/jetbrains-mono.woff2') format('woff2');font-weight:400 700;font-style:normal;font-display:swap}
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root, [data-theme="dark"] {
  --bg: #0d1117; --surface: #141c24; --card: #141c24; --text: #f0f4f8; --text-dim: #9ab0c4;
  --text-dimmer: #6b8094; --accent: #1ee3a4; --accent-soft: rgba(30,227,164,0.12);
  --accent-line: rgba(30,227,164,0.35); --coral: #ff7a45; --border: #243242;
}
[data-theme="light"] {
  --bg: #f5f4ef; --surface: #ebeae2; --card: #ffffff; --text: #111315; --text-dim: #49545e;
  --text-dimmer: #68737d; --accent: #0e8a5f; --accent-soft: rgba(14,138,95,0.10);
  --accent-line: rgba(14,138,95,0.32); --coral: #d94c1f; --border: #dedcd4;
}
html, body {
  background: var(--bg); color: var(--text); font-family: 'Archivo', system-ui, sans-serif;
  font-size: 15px; line-height: 1.65; min-height: 100vh;
}
.container { max-width: 920px; margin: 0 auto; padding: 36px 20px 72px; }
.container.narrow { max-width: 760px; }
.nav { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 32px; }
.back-link { font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 700; color: var(--accent); text-decoration: none; letter-spacing: 0.05em; }
.back-link:hover { text-decoration: underline; }
.nav-links { display: flex; flex-wrap: wrap; gap: 14px; font-family: 'JetBrains Mono', monospace; font-size: 11px; }
.nav-links a { color: var(--text-dim); text-decoration: none; }
.nav-links a:hover { color: var(--accent); }
.eyebrow { font-family: 'JetBrains Mono', monospace; font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--accent); margin-bottom: 6px; }
h1 { font-family: 'Anton', sans-serif; font-size: clamp(32px, 6vw, 46px); letter-spacing: 0.02em; text-transform: uppercase; line-height: 1.0; margin-bottom: 10px; }
.lead { font-size: 15.5px; color: var(--text-dim); margin-bottom: 26px; max-width: 68ch; }
.lead strong { color: var(--text); }
.sec { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 20px; margin-bottom: 16px; }
.sec.accent-top { border-top: 3px solid var(--accent); }
h2 { font-family: 'JetBrains Mono', monospace; font-size: 11.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--accent); margin-bottom: 10px; }
h3 { font-family: 'Anton', sans-serif; font-size: 20px; letter-spacing: 0.02em; text-transform: uppercase; margin-bottom: 6px; }
p, li { color: var(--text-dim); font-size: 14.5px; }
p strong, li strong { color: var(--text); }
p + p { margin-top: 10px; }
ul { padding-left: 18px; margin-top: 6px; display: flex; flex-direction: column; gap: 6px; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.badge { display: inline-block; font-family: 'JetBrains Mono', monospace; font-size: 10px; font-weight: 700; letter-spacing: 0.05em; padding: 2px 7px; border-radius: 5px; background: var(--surface); border: 1px solid var(--border); color: var(--text-dim); text-transform: uppercase; }
.badge.hi { background: var(--accent-soft); border-color: var(--accent-line); color: var(--accent); }
.grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
.stat-card { background: var(--surface); border: 1px solid var(--border); border-radius: 11px; padding: 14px; }
.stat-k { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; color: var(--text-dimmer); text-transform: uppercase; letter-spacing: 0.07em; }
.stat-v { font-family: 'JetBrains Mono', monospace; font-size: 15px; font-weight: 700; color: var(--text); margin-top: 3px; }
.cta { display: inline-block; background: var(--accent); color: #0b1116; font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; padding: 11px 16px; border-radius: 10px; text-decoration: none; text-transform: uppercase; }
[data-theme="light"] .cta { color: #ffffff; }
.cta:hover { opacity: 0.92; text-decoration: none; }
.cta.secondary { background: var(--surface); color: var(--text); border: 1px solid var(--border); }
.cta-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.table-wrap { overflow-x: auto; margin-top: 12px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 10px 9px; border-bottom: 1px solid var(--border); vertical-align: top; }
th { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-dimmer); white-space: nowrap; }
td { color: var(--text-dim); }
td strong { color: var(--text); }
.search-input { width: 100%; max-width: 340px; background: var(--bg); border: 1px solid var(--border); border-radius: 9px; color: var(--text); font-family: 'Archivo', sans-serif; font-size: 14px; padding: 9px 12px; margin-bottom: 10px; outline: none; }
.search-input:focus { border-color: var(--accent); }
.dbar-row { display: grid; grid-template-columns: 104px 1fr 38px; align-items: center; gap: 8px; margin-bottom: 7px; }
.dbar-lbl { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; color: var(--text-dim); }
.dbar-track { height: 6px; background: var(--surface); border-radius: 99px; overflow: hidden; }
.dbar-fill { height: 100%; background: var(--accent); border-radius: 99px; }
.dbar-val { font-family: 'JetBrains Mono', monospace; font-size: 11px; text-align: right; color: var(--text); }
.cit { padding: 9px 0; border-bottom: 1px solid var(--border); font-size: 13px; color: var(--text-dim); }
.cit:last-child { border-bottom: none; }
.cit-id { font-family: 'JetBrains Mono', monospace; font-size: 11px; font-weight: 700; color: var(--accent); margin-right: 6px; }
.sport-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.sport-link-card { display: block; background: var(--card); border: 1px solid var(--border); border-radius: 11px; padding: 13px 14px; text-decoration: none; transition: border-color 0.14s; }
.sport-link-card:hover { border-color: var(--accent); text-decoration: none; }
.sport-link-name { font-family: 'Anton', sans-serif; font-size: 18px; color: var(--text); text-transform: uppercase; letter-spacing: 0.02em; line-height: 1.1; }
.sport-link-meta { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; color: var(--text-dim); margin-top: 4px; }
.foot { margin-top: 44px; padding-top: 20px; border-top: 1px solid var(--border); display: flex; flex-wrap: wrap; gap: 14px; font-family: 'JetBrains Mono', monospace; font-size: 11px; color: var(--text-dimmer); }
.foot a { color: var(--text-dim); }
"""

THEME_SCRIPT = "<script>(function(){try{var s=localStorage.getItem('builtfor_theme');document.documentElement.dataset.theme=s==='dark'?'dark':'light';}catch(e){}})();</script>"


def format_citations_inline(src_str: str, sources_map: dict) -> str:
    if not src_str:
        return '<span>Literature synthesis</span>'
    codes = [c.strip() for c in src_str.split(',') if re.match(r'^S\d+$', c.strip())]
    if not codes:
        return f'<span>{esc(src_str)}</span>'
    parts = []
    for code in codes:
        entry = sources_map.get(code)
        if not entry:
            parts.append(esc(code))
            continue
        short_author = entry['citation'].split('(')[0].split(',')[0].strip()
        yr_m = re.search(r'\((\d{4})', entry['citation'])
        yr = yr_m.group(1) if yr_m else ''
        label = f'{code} ({short_author} {yr})'.strip() if short_author else code
        if entry['url']:
            parts.append(f'<a href="{esc(entry["url"])}" target="_blank" rel="noopener" title="{esc(entry["citation"])}">{esc(label)}</a>')
        else:
            parts.append(f'<span title="{esc(entry["citation"])}">{esc(label)}</span>')
    return ' · '.join(parts)


def extract_sample_hint(notes: str) -> str:
    if not notes:
        return '—'
    m = re.search(r'\b[nN]\s*=\s*\d[\d,+–\-]*', notes)
    if m:
        return m.group(0)
    m2 = re.search(r'\b\d{2,4}-player\b|\b\d{2,4}\s+players?\b', notes)
    if m2:
        return m2.group(0)
    return 'Cohort / review'


def render_methodology(sports_data, sources_map):
    unique_sports = sorted({s['sport'] for s in sports_data})
    rows_html = []
    for s in sorted(sports_data, key=lambda x: (x['sport'].lower(), x['sex'], x['id'])):
        p = s['physical']
        m = s.get('meta', {})
        ev_label, ev_hi = EVIDENCE_LABELS.get(m.get('evidenceTier', 'cohort'), ('Peer-reviewed Cohort', False))
        bf_label = BF_LABELS.get(m.get('bfMethod', 'est'), 'Estimate')
        slug = slugify(s['sport'])
        sample_hint = extract_sample_hint(s.get('notes', ''))
        cit_html = format_citations_inline(s.get('sources', ''), sources_map)
        h_txt = f"{p['heightMean']} ± {p['heightSD']}" if p['heightSD'] else str(p['heightMean'])
        w_txt = f"{p['weightMean']} ± {p['weightSD']}" if p['weightSD'] else str(p['weightMean'])
        rows_html.append(f"""
        <tr data-search="{esc((s['sport'] + ' ' + (s.get('position') or '') + ' ' + s['sex'] + ' ' + m.get('evidenceTier', '')).lower())}">
          <td><strong><a href="./sports/{slug}.html">{esc(s['sport'])}</a></strong><div style="font-size:12px;">{esc(s.get('position') or 'All')}</div></td>
          <td style="font-family:'JetBrains Mono',monospace;">{esc(s['sex'])}</td>
          <td style="font-family:'JetBrains Mono',monospace;white-space:nowrap;">{esc(h_txt)} cm</td>
          <td style="font-family:'JetBrains Mono',monospace;white-space:nowrap;">{esc(w_txt)} kg</td>
          <td style="font-family:'JetBrains Mono',monospace;white-space:nowrap;">{p['bfMean']}% <div style="font-size:10.5px;color:var(--text-dimmer);">{esc(bf_label)}</div></td>
          <td><span class="badge{' hi' if ev_hi else ''}">{esc(ev_label)}</span><div style="font-size:11px;margin-top:3px;">{esc(sample_hint)}</div></td>
          <td style="font-size:12px;">{cit_html}</td>
        </tr>""")

    page = f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BUILTFOR Methodology — Elite Inclusion Criteria, Normalisation &amp; {len(sources_map)} Citations</title>
  <meta name="description" content="How BUILTFOR defines elite cohorts, pools sample sizes, normalises height, weight, FFMI, DXA body fat, and proportions across {len(unique_sports)} sports and {len(sources_map)} peer-reviewed sources.">
  <link rel="canonical" href="{SITE_URL}/methodology.html">
  {THEME_SCRIPT}
  <style>{SHARED_HEAD_CSS.replace('{font_prefix}', './')}</style>
</head>
<body>
  <div class="container">
    <nav class="nav" aria-label="Site navigation">
      <a class="back-link" href="./">← BACK TO BUILTFOR</a>
      <div class="nav-links">
        <a href="./sports/">77 SPORTS</a>
        <a href="./about.html">ABOUT</a>
        <a href="./terms.html">TERMS</a>
        <a href="./privacy.html">PRIVACY</a>
      </div>
    </nav>

    <div class="eyebrow">OPEN METHODOLOGY · {len(sports_data)} PROFILES · {len(unique_sports)} SPORTS · {len(sources_map)} SOURCES</div>
    <h1>HOW BUILTFOR MEASURES ELITE OVERLAP</h1>
    <p class="lead">Every anthropometric norm, formula, evidence grade, and peer-reviewed citation powering BUILTFOR across {len(unique_sports)} sports is documented openly below.</p>

    <div class="sec accent-top">
      <h2>1. Inclusion Criteria for &ldquo;Elite&rdquo; Cohorts</h2>
      <p>To prevent recreational gym averages or youth samples from distorting benchmarks, we prioritise adult senior cohorts meeting explicit competitive thresholds:</p>
      <ul>
        <li><strong>Tier 1 — Meta-Analysis / International / Olympic (<code>meta</code>, variance factor τ = 1.00):</strong> Systematic reviews, meta-analyses, Olympic Games multi-nation cohorts (e.g., Kerr 2007 Olympic rowers), Tier-1 professional leagues (NBA/WNBA, ATP/WTA, top-flight European soccer, URC/Super Rugby/Six Nations), or All-Ireland senior inter-county GAA cohorts.</li>
        <li><strong>Tier 2 — Multi-Study Pooled Cohorts (<code>pooled</code>, τ = 1.03):</strong> Two or more independent peer-reviewed national/international cohorts combined via exact Cochrane sample-size-weighted pooling (preserving both within-study and between-study variance).</li>
        <li><strong>Tier 3 — Single Peer-Reviewed Cohort (<code>cohort</code>, τ = 1.06):</strong> One published national-team or competitive adult study (e.g., Higham 2013 international Rugby Sevens, n=18; Barlow 2016 competitive female surfers, n=31).</li>
        <li><strong>Tier 4 — Emerging / Sparse Literature (<code>emerging</code>, τ = 1.12):</strong> Newer or low-literature sports (e.g., HYROX, Pickleball, Arm wrestling, or remaining male-scaled female estimates). We apply a 12% variance inflation so sparse data never creates false razor-sharp cliffs, and badge these openly on every sport card.</li>
      </ul>
    </div>

    <div class="sec">
      <h2>2. Sample Sizes &amp; Cochrane Meta-Analytic Pooling</h2>
      <p>Where multiple peer-reviewed cohorts exist for the same sport, sex, and position, we combine their means and standard deviations using the Cochrane Handbook formula rather than picking one favourite paper: total sample <em>N = &Sigma;n<sub>i</sub></em>, pooled mean <em>X&#772; = (&Sigma;n<sub>i</sub>x&#772;<sub>i</sub>)/N</em>, and pooled total SD incorporating both within-study variance and between-study dispersion.</p>
      <div class="grid-2" style="margin-top:12px;">
        <div class="stat-card"><div class="stat-k">Pro Male Soccer Meta-Analysis (S110)</div><div class="stat-v">N = 2,500+ (210 cohorts)</div></div>
        <div class="stat-card"><div class="stat-k">Multi-Sport ISAK Reference (S74)</div><div class="stat-v">N = 1,488 elite athletes</div></div>
        <div class="stat-card"><div class="stat-k">Elite M/F Soccer ISAK (S111)</div><div class="stat-v">N = 357 (M &amp; F + GKs)</div></div>
        <div class="stat-card"><div class="stat-k">Female Rugby Sevens Pool (S109)</div><div class="stat-v">N = 307 (4 cohorts)</div></div>
        <div class="stat-card"><div class="stat-k">Inter-County GAA &amp; Camogie (S25/S104/S106)</div><div class="stat-v">N = 240 M GF · 210 Camogie · 145 Hurling</div></div>
        <div class="stat-card"><div class="stat-k">Irish Jockeys DXA Pool (S119/S120)</div><div class="stat-v">N = 201 (Flat, NH &amp; Female)</div></div>
      </div>
    </div>

    <div class="sec">
      <h2>3. How Proportions &amp; Body Composition Are Normalised</h2>
      <ul>
        <li><strong>2D Bivariate Mahalanobis Distance for (Height, Weight):</strong> Within open-class sports, stature and body mass correlate at roughly <em>&rho; &approx; 0.70</em> (Norton &amp; Olds 2001). Scoring Height, Weight, and BMI separately triple-counts the same two variables. Instead, BUILTFOR computes the 2D Mahalanobis distance <em>D<sub>M</sub> = &radic;((z<sub>H</sub>&sup2; &minus; 2&rho;z<sub>H</sub>z<sub>W</sub> + z<sub>W</sub>&sup2;) / (1 &minus; &rho;&sup2;))</em> and maps <em>D<sub>M</sub> / &radic;2</em> through a smooth plateau-Gaussian kernel. Proportional tall+heavy athletes are rewarded rather than double-penalised.</li>
        <li><strong>Fat-Free Mass Index (FFMI) Muscularity Sub-Score:</strong> Two 180 cm / 100 kg athletes at 11% vs 29% body fat have identical BMI (30.9) but vastly different muscularity (FFMI 27.5 vs 21.9). BUILTFOR scores FFMI asymmetrically: carrying more lean muscle than the elite mean is lightly tolerated (&sigma; = 2.2) in collision/strength sports and tightly penalised (&sigma; = 1.6) in gravity-limited endurance sports (marathon, cycling, climbing, high jump, horse racing).</li>
        <li><strong>DXA-Equivalent Body-Fat Calibration:</strong> Meta-analytic evidence (Sebasti&aacute;-Rico et al. 2023, S110; Dunne et al. 2022, S119) proves skinfold equations systematically read ~2&ndash;3 percentage points lower than DXA scans. Every profile stores its measurement method (<code>dxa</code>, <code>4c</code>, <code>bia</code>, <code>skf</code>, <code>est</code>), and skinfold-only norms receive a <strong>+2.0% DXA-equivalent offset</strong> during scoring so skinfold-sourced sports are not judged artificially stricter than DXA-sourced sports.</li>
        <li><strong>Directional Arm Span Polarity:</strong> Arm span uses sport-specific polarity: <code>+1</code> rewards longer reach (basketball, rowing, swimming, boxing, volleyball, climbing, goalkeepers, racquet sports), whereas <code>&minus;1</code> rewards compact levers (powerlifting, Olympic weightlifting, gymnastics, calisthenics, arm wrestling).</li>
        <li><strong>Weight-Class &amp; HYROX Exemptions:</strong> Pooled multi-division combat/strength profiles (e.g., Judo, BJJ) have wide body-mass SDs because they span multiple weight divisions, not low selectivity; flagging <code>weightClass = true</code> exempts them from wide-SD spread penalties. HYROX uses mass-decoupled weights (38% Mahalanobis / 30% FFMI / 32% BF%) reflecting Brandt et al. 2025 (S114), where VO<sub>2</sub>max and BF% predicted race time while raw body mass did not.</li>
        <li><strong>Ireland Population Baseline:</strong> Distinctiveness bonuses calibrate against Irish adult reference norms (179.0 cm / 76.0 kg male; 164.5 cm / 61.0 kg female) paired with an Ireland accessibility factor (0.90&ndash;1.00).</li>
      </ul>
    </div>

    <div class="sec">
      <h2>4. What Anthropometry Does NOT Measure (Limitations)</h2>
      <p>BUILTFOR compares physical structure against elite benchmarks — it cannot measure motor skill, hand-eye coordination, aerobic genetics (VO<sub>2</sub>max), muscle fibre composition, injury history, coaching access, or enjoyment. Scores are designed to widen your curiosity across 77 sports — never to rule out a sport you love. Read our <a href="./terms.html">Terms &amp; Health Disclaimer</a> for full context.</p>
    </div>

    <div class="sec">
      <h2>5. Complete Sport-by-Sport Reference Table ({len(sports_data)} Profiles · {len(unique_sports)} Sports)</h2>
      <p style="margin-bottom:10px;">Every profile below links to its dedicated sport guide and primary peer-reviewed citation(s).</p>
      <input type="search" class="search-input" id="meth-search" placeholder="Filter by sport, position, sex, or tier..." aria-label="Filter methodology table">
      <div class="table-wrap">
        <table id="meth-table">
          <thead>
            <tr>
              <th>Sport &amp; Position</th>
              <th>Sex</th>
              <th>Height</th>
              <th>Weight</th>
              <th>BF% (Method)</th>
              <th>Evidence &amp; Sample</th>
              <th>Primary Citations</th>
            </tr>
          </thead>
          <tbody>
            {''.join(rows_html)}
          </tbody>
        </table>
      </div>
    </div>

    <footer class="foot">
      <a href="./">Matcher App</a>
      <a href="./sports/">77 Sports Directory</a>
      <a href="./about.html">About</a>
      <a href="./terms.html">Terms &amp; Health Disclaimer</a>
      <a href="./privacy.html">Privacy Notice</a>
    </footer>
  </div>
  <script>
  (function(){{
    var inp = document.getElementById('meth-search');
    if (!inp) return;
    var rows = Array.prototype.slice.call(document.querySelectorAll('#meth-table tbody tr'));
    inp.addEventListener('input', function() {{
      var q = inp.value.trim().toLowerCase();
      rows.forEach(function(tr) {{
        tr.style.display = (!q || tr.dataset.search.indexOf(q) !== -1) ? '' : 'none';
      }});
    }});
  }})();
  </script>
</body>
</html>
"""
    with open(os.path.join(BASE_DIR, 'methodology.html'), 'w', encoding='utf-8') as f:
        f.write(page)
    print(f'Generated methodology.html ({len(sports_data)} rows)')


def render_sport_pages(sports_data, regional_scores, elite_comparisons, ireland_playbooks, sources_map):
    os.makedirs(SPORTS_DIR, exist_ok=True)
    by_sport = defaultdict(list)
    for s in sports_data:
        by_sport[s['sport']].append(s)

    slugs = []
    by_cat = defaultdict(list)

    for sport_name in sorted(by_sport.keys(), key=lambda x: x.lower()):
        profiles = sorted(by_sport[sport_name], key=lambda x: (x['sex'], x['id']))
        slug = slugify(sport_name)
        slugs.append((sport_name, slug, profiles))
        by_cat[profiles[0]['category']].append((sport_name, slug, profiles))

        pb = ireland_playbooks.get(sport_name)
        ie_score = max(regional_scores.get(p['id'], [5])[0] for p in profiles)
        maps_q = (pb['mapsQuery'] if pb else f'{sport_name} club Ireland')
        maps_url = 'https://www.google.com/maps/search/' + quote(maps_q)

        # Build profile cards
        prof_cards = []
        all_source_codes = []
        raw_sources_fallback = []
        for s in profiles:
            p = s['physical']
            m = s.get('meta', {})
            ev_label, ev_hi = EVIDENCE_LABELS.get(m.get('evidenceTier', 'cohort'), ('Peer-reviewed Cohort', False))
            bf_label = BF_LABELS.get(m.get('bfMethod', 'est'), 'Estimate')
            raw_bf = p['bfMean']
            dxa_bf = round(raw_bf + 2.0, 1) if m.get('bfMethod') == 'skf' else raw_bf
            ffmi = round((p['weightMean'] * (1 - dxa_bf / 100.0)) / ((p['heightMean'] / 100.0) ** 2), 1)
            quote_txt = elite_comparisons.get(s['id'], '')
            sex_lbl = 'Male' if s['sex'] == 'M' else 'Female'
            extras = []
            if p.get('wingspanRatio'):
                extras.append(f"Wingspan {p['wingspanRatio']}&times;")
            if p.get('sittingHeightRatio'):
                extras.append(f"Torso ratio {p['sittingHeightRatio']}")
            extra_html = f"<div style='margin-top:6px;font-family:JetBrains Mono,monospace;font-size:11.5px;color:var(--text-dim);'>{' · '.join(extras)}</div>" if extras else ''

            prof_cards.append(f"""
            <div class="sec">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                <div>
                  <div class="eyebrow" style="margin-bottom:2px;">{esc(sex_lbl)} · {esc(s.get('position') or 'All positions')}</div>
                  <h3>{esc(sport_name)} ({esc(s['sex'])})</h3>
                </div>
                <span class="badge{' hi' if ev_hi else ''}">{esc(ev_label)}</span>
              </div>
              <div class="grid-2">
                <div class="stat-card"><div class="stat-k">Elite Height</div><div class="stat-v">{p['heightMean']} &plusmn; {p['heightSD']} cm</div></div>
                <div class="stat-card"><div class="stat-k">Elite Weight</div><div class="stat-v">{p['weightMean']} &plusmn; {p['weightSD']} kg</div></div>
                <div class="stat-card"><div class="stat-k">Body Fat ({esc(bf_label)})</div><div class="stat-v">{p['bfMean']}%{f' (DXA-eq {dxa_bf}%)' if m.get('bfMethod') == 'skf' else ''}</div></div>
                <div class="stat-card"><div class="stat-k">BMI / Est. FFMI</div><div class="stat-v">BMI {p['bmiMean']} · FFMI {ffmi}</div></div>
              </div>
              {extra_html}
              {f'<p style="margin-top:12px;">{esc(quote_txt)}</p>' if quote_txt else ''}
              {f'<p style="margin-top:8px;font-size:13px;"><strong>Cohort notes:</strong> {esc(s["notes"])}</p>' if s.get('notes') else ''}
            </div>""")

            if s.get('sources'):
                codes = [c.strip() for c in s['sources'].split(',') if re.match(r'^S\d+$', c.strip())]
                if codes:
                    for c in codes:
                        if c not in all_source_codes:
                            all_source_codes.append(c)
                elif s['sources'] not in raw_sources_fallback:
                    raw_sources_fallback.append(s['sources'])

        # Physical demand bars (from first profile)
        d = profiles[0]['demands']
        demands_list = [
            ('AEROBIC', d.get('aerobic', 0)),
            ('ANAEROBIC', d.get('anaerobic', 0)),
            ('STRENGTH', d.get('maxStrength', 0)),
            ('POWER', d.get('power', 0)),
            ('SPEED', d.get('speed', 0)),
            ('ENDURANCE', d.get('endurance', 0)),
            ('COORDINATION', d.get('coordination', 0)),
            ('FLEXIBILITY', d.get('flexibility', 0)),
            ('REACTION', d.get('reaction', 0)),
        ]
        demand_html = ''.join(
            f'<div class="dbar-row"><span class="dbar-lbl">{lbl}</span><div class="dbar-track"><div class="dbar-fill" style="width:{val*10}%"></div></div><span class="dbar-val">{val}/10</span></div>'
            for lbl, val in demands_list if val
        )

        # Ireland section
        if pb:
            club_links = f'<a class="cta" href="{esc(maps_url)}" target="_blank" rel="noopener">Find local clubs on Google Maps →</a>'
            if pb.get('clubFinderUrl'):
                club_links += f'<a class="cta secondary" href="{esc(pb["clubFinderUrl"])}" target="_blank" rel="noopener">{esc(pb["clubFinderName"])} →</a>'
            if pb.get('secondaryUrl'):
                club_links += f'<a class="cta secondary" href="{esc(pb["secondaryUrl"])}" target="_blank" rel="noopener">{esc(pb["secondaryName"])} →</a>'
            ireland_html = f"""
            <div class="sec accent-top">
              <h2>Start {esc(sport_name)} in Ireland (Starter Playbook)</h2>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
                <span class="badge hi">{esc(pb['entryType'])}</span>
                <span class="badge">{esc(pb['soloFriendly'])}</span>
                <span class="badge">{esc(pb['typicalCost'])}</span>
                <span class="badge">Ireland Access {ie_score}/10</span>
              </div>
              <p><strong>First 60 minutes:</strong> {esc(pb['firstHour'])}</p>
              <p><strong>Ireland tip:</strong> {esc(pb['insiderTip'])}</p>
              <div class="grid-2" style="margin-top:12px;">
                <div class="stat-card"><div class="stat-k">Day 1 (&euro;0 Spend)</div><p style="margin-top:4px;font-size:13px;">{esc(pb['dayOneKit'])}</p></div>
                <div class="stat-card"><div class="stat-k">After 3 Sessions</div><p style="margin-top:4px;font-size:13px;">{esc(pb['starterKit'])}</p></div>
              </div>
              <div class="cta-row">{club_links}</div>
            </div>"""
        else:
            ireland_html = f"""
            <div class="sec accent-top">
              <h2>Try {esc(sport_name)} in Ireland</h2>
              <p>Ireland accessibility score: <strong>{ie_score}/10</strong>. Equipment barrier: <strong>{esc(profiles[0]['categorical'].get('equipmentCost', 'Moderate'))}</strong>.</p>
              <div class="cta-row">
                <a class="cta" href="{esc(maps_url)}" target="_blank" rel="noopener">Find {esc(sport_name)} clubs on Google Maps →</a>
                <a class="cta secondary" href="../">Compare Your Build in Matcher →</a>
              </div>
            </div>"""

        # Citations section
        cit_items = []
        for code in all_source_codes:
            e = sources_map.get(code)
            if not e:
                continue
            link = f' <div><a href="{esc(e["url"])}" target="_blank" rel="noopener">View source →</a></div>' if e['url'] else ''
            cit_items.append(f'<div class="cit"><span class="cit-id">{esc(code)}</span>{esc(e["citation"])}{link}</div>')
        for raw in raw_sources_fallback:
            cit_items.append(f'<div class="cit">{esc(raw)}</div>')
        cit_html = ''.join(cit_items) or '<div class="cit">Peer-reviewed literature synthesis (see <a href="../methodology.html">Methodology</a>).</div>'

        first_p = profiles[0]['physical']
        meta_desc = f"Elite {sport_name} anthropometric benchmarks ({first_p['heightMean']} cm, {first_p['weightMean']} kg), physical demands, peer-reviewed citations, and Ireland club guide on BUILTFOR."

        ld_json = json.dumps({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            'name': f'{sport_name} Elite Body Type & Ireland Club Guide — BUILTFOR',
            'url': f'{SITE_URL}/sports/{slug}.html',
            'description': meta_desc,
            'isPartOf': {'@type': 'WebSite', 'name': 'BUILTFOR', 'url': f'{SITE_URL}/'},
        }, ensure_ascii=False)

        sport_page = f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(sport_name)} Elite Body Type &amp; Ireland Club Guide — BUILTFOR</title>
  <meta name="description" content="{esc(meta_desc)}">
  <link rel="canonical" href="{SITE_URL}/sports/{slug}.html">
  <meta property="og:title" content="{esc(sport_name)} Elite Body Type &amp; Ireland Club Guide — BUILTFOR">
  <meta property="og:description" content="{esc(meta_desc)}">
  <meta property="og:url" content="{SITE_URL}/sports/{slug}.html">
  <meta property="og:type" content="article">
  <script type="application/ld+json">{ld_json}</script>
  {THEME_SCRIPT}
  <style>{SHARED_HEAD_CSS.replace('{font_prefix}', '../')}</style>
</head>
<body>
  <div class="container narrow">
    <nav class="nav" aria-label="Site navigation">
      <a class="back-link" href="./">← ALL 77 SPORTS</a>
      <div class="nav-links">
        <a href="../">MATCHER APP</a>
        <a href="../methodology.html">METHODOLOGY</a>
        <a href="../about.html">ABOUT</a>
        <a href="../terms.html">TERMS</a>
      </div>
    </nav>

    <div class="eyebrow">{esc(profiles[0]['category'])} · {len(profiles)} {'ELITE PROFILE' if len(profiles)==1 else 'ELITE PROFILES'}</div>
    <h1>{esc(sport_name)}</h1>
    <p class="lead">Published anthropometric benchmarks, physical demands, and Ireland club links for elite {esc(sport_name.lower())} athletes.</p>

    <div class="cta-row" style="margin-top:-10px;margin-bottom:22px;">
      <a class="cta" href="../">CHECK YOUR OVERLAP IN 10 SECONDS →</a>
    </div>

    {''.join(prof_cards)}

    {ireland_html}

    <div class="sec">
      <h2>Physical Demands Profile</h2>
      {demand_html}
    </div>

    <div class="sec">
      <h2>Peer-Reviewed Sources</h2>
      {cit_html}
    </div>

    <footer class="foot">
      <a href="../">Matcher App</a>
      <a href="./">All 77 Sports</a>
      <a href="../methodology.html">Methodology</a>
      <a href="../about.html">About</a>
      <a href="../terms.html">Terms &amp; Health Disclaimer</a>
      <a href="../privacy.html">Privacy Notice</a>
    </footer>
  </div>
</body>
</html>
"""
        with open(os.path.join(SPORTS_DIR, f'{slug}.html'), 'w', encoding='utf-8') as f:
            f.write(sport_page)

    # Generate sports/index.html directory
    cat_sections = []
    for cat in sorted(by_cat.keys()):
        cards = []
        for sname, slug, profs in by_cat[cat]:
            sexes = '/'.join(sorted({p['sex'] for p in profs}))
            has_pb = sname in ireland_playbooks
            cards.append(f"""
            <a class="sport-link-card" href="./{slug}.html">
              <div class="sport-link-name">{esc(sname)}</div>
              <div class="sport-link-meta">{len(profs)} {'profile' if len(profs)==1 else 'profiles'} ({sexes}){' · <span style="color:var(--accent);font-weight:700;">IE PLAYBOOK</span>' if has_pb else ''}</div>
            </a>""")
        cat_sections.append(f'<div class="sec"><h2>{esc(cat)} ({len(by_cat[cat])})</h2><div class="sport-grid">{"".join(cards)}</div></div>')

    dir_page = f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>All {len(slugs)} Sports — Elite Anthropometric Profiles &amp; Ireland Guides | BUILTFOR</title>
  <meta name="description" content="Browse elite athlete height, weight, body fat, FFMI, peer-reviewed citations, and Ireland starter guides across all {len(slugs)} sports in BUILTFOR.">
  <link rel="canonical" href="{SITE_URL}/sports/">
  {THEME_SCRIPT}
  <style>{SHARED_HEAD_CSS.replace('{font_prefix}', '../')}</style>
</head>
<body>
  <div class="container">
    <nav class="nav" aria-label="Site navigation">
      <a class="back-link" href="../">← BACK TO MATCHER</a>
      <div class="nav-links">
        <a href="../methodology.html">METHODOLOGY</a>
        <a href="../about.html">ABOUT</a>
        <a href="../terms.html">TERMS</a>
        <a href="../privacy.html">PRIVACY</a>
      </div>
    </nav>

    <div class="eyebrow">{len(slugs)} SPORTS · {len(sports_data)} PROFILES · {len(ireland_playbooks)} IRELAND STARTER PLAYBOOKS</div>
    <h1>ALL {len(slugs)} SPORTS DIRECTORY</h1>
    <p class="lead">Explore published elite athlete norms, physical demands, peer-reviewed sources, and Irish club entry guides for every sport in BUILTFOR.</p>

    {''.join(cat_sections)}

    <footer class="foot">
      <a href="../">Matcher App</a>
      <a href="../methodology.html">Methodology</a>
      <a href="../about.html">About</a>
      <a href="../terms.html">Terms &amp; Health Disclaimer</a>
      <a href="../privacy.html">Privacy Notice</a>
    </footer>
  </div>
</body>
</html>
"""
    with open(os.path.join(SPORTS_DIR, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(dir_page)

    print(f'Generated sports/index.html + {len(slugs)} per-sport pages in sports/')
    return slugs


def render_robots_and_sitemap(slugs):
    robots = f"""User-agent: *
Allow: /

Sitemap: {SITE_URL}/sitemap.xml
"""
    with open(os.path.join(BASE_DIR, 'robots.txt'), 'w', encoding='utf-8') as f:
        f.write(robots)

    urls = [
        (f'{SITE_URL}/', '1.0', 'weekly'),
        (f'{SITE_URL}/methodology.html', '0.9', 'monthly'),
        (f'{SITE_URL}/sports/', '0.9', 'monthly'),
        (f'{SITE_URL}/about.html', '0.7', 'monthly'),
        (f'{SITE_URL}/terms.html', '0.5', 'yearly'),
        (f'{SITE_URL}/privacy.html', '0.5', 'yearly'),
    ]
    for _, slug, _ in slugs:
        urls.append((f'{SITE_URL}/sports/{slug}.html', '0.8', 'monthly'))

    url_xml = '\n'.join(
        f'  <url><loc>{u}</loc><lastmod>{TODAY}</lastmod><changefreq>{freq}</changefreq><priority>{prio}</priority></url>'
        for u, prio, freq in urls
    )
    sitemap = f"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
{url_xml}
</urlset>
"""
    with open(os.path.join(BASE_DIR, 'sitemap.xml'), 'w', encoding='utf-8') as f:
        f.write(sitemap)
    print(f'Generated robots.txt and sitemap.xml ({len(urls)} URLs)')


def main():
    sports_data, regional_scores, elite_comparisons, ireland_playbooks, sources_map = load_app_data()
    render_methodology(sports_data, sources_map)
    slugs = render_sport_pages(sports_data, regional_scores, elite_comparisons, ireland_playbooks, sources_map)
    render_robots_and_sitemap(slugs)


if __name__ == '__main__':
    main()
