# Scoring Engine Reference (V2 App / v3 Engine)

BUILTFOR's live scoring engine lives in `scoreSportV2()` in `index.html`. All 171 profiles across 77 sports are evaluated in real time when the user adjusts sex, height, weight, build, weight scenario, optional arm span, or motivation hook.

## 1. Effective User Metrics (`getEffectiveMetrics`)

- **Body fat estimate (`BUILD_BF`):**
  - Male: `lean = 11%`, `average = 20%`, `extra = 29%`
  - Female: `lean = 19%`, `average = 27%`, `extra = 35%`
- **Weight scenarios (`computeWeightModes`):**
  - `current`: user's weight and estimated BF% today.
  - `leaner`: preserves estimated Fat-Free Mass (`FFM = W × (1 - BF/100)`) down to an athletic target BF% (`12%` M, `20%` F).
  - `muscle`: projects `+8%` body mass with improved leanness.
- **Derived indices:** `BMI = W / (H/100)²`, `FFMI = (W × (1 - BF/100)) / (H/100)²`.

## 2. Core Frame Fit (`frameFit`)

- **Evidence-tier variance inflation (`EVIDENCE_TAU`):**
  - `meta = 1.00`, `pooled = 1.03`, `cohort = 1.06`, `emerging = 1.12`
  - `hSD = max(4.5, heightSD || heightMean * 0.035) * tau`
  - `wSD = max(5.0, weightSD || weightMean * 0.08) * tau`
- **2D Bivariate Mahalanobis `(H, W)` (`ρ = 0.70`):**
  - `mahaD = sqrt((zH² - 2*0.70*zH*zW + zW²) / (1 - 0.70²))`
  - `mahalanobisHWFit = bellFit(mahaD / √2, 1.0)`
  - Replaces univariate H + W + BMI double-counting while capturing height-for-weight proportionality.
- **DXA-calibrated Body Fat Fit (`bfFit`):**
  - Skinfold-only norms (`bfMethod === 'skf'`) receive a `+2.0%` DXA-equivalent offset (`eliteBF = rawBF + 2.0`).
  - `bfFit = max(0.50, 1.0 - max(0, userBF - eliteBF) / 30)`
- **Asymmetric FFMI Muscularity Fit (`ffmiFit`):**
  - Compares `userFFMI` against `sportFFMI` (using DXA-calibrated `eliteBF`).
  - Above-elite FFMI gets a forgiving `ffmiSD = 2.2` on strength/collision/mixed sports and strict `1.6` on gravity-limited endurance sports (Distance running, Cycling, Climbing, High jump, Horse racing).
- **Directional Wingspan (`wsFit`, optional):**
  - `wingspanDir = +1` (Basketball, Rowing, Swimming, Boxing, Volleyball, Climbing, Kayaking, Racquet, Goalkeepers, etc.): rewards longer reach (`>= targetWS`).
  - `wingspanDir = -1` (Powerlifting, Olympic weightlifting, Gymnastics, Calisthenics, Arm wrestling): rewards shorter/compact levers (`<= targetWS`).
  - `wingspanDir = 0`: neutral (omitted).
- **Weights:**
  - Standard: `0.58 * maha + 0.24 * ffmi + 0.18 * bf` (with wingspan: `0.50 / 0.22 / 0.16 / 0.12`).
  - HYROX mass-decoupled: `0.38 * maha + 0.30 * ffmi + 0.32 * bf` (with wingspan: `0.34 / 0.28 / 0.28 / 0.10`).

## 3. Selectivity, Distinctiveness & Ireland Access

- **Demand & SD selectivity (`selectivity`):**
  - Skipped when `hook === 'skill'` so precision/craft sports surface naturally.
  - Sedentary suppression: `physAvg < 4.0` → `×0.72`, `physAvg < 5.0` → `×0.84`.
  - Wide-SD spread penalty applies only to non-weight-class, non-HYROX sports (`!meta.weightClass && !isHyrox`), preventing false penalties on pooled weight-class combat/strength sports like Judo.
- **Ireland distinctiveness (`distinctBonus`):**
  - Uses Irish adult population norms (`179.0 cm / 76.0 kg` M, `164.5 cm / 61.0 kg` F).
- **Ireland accessibility (`regFactor`):**
  - `0.90 + 0.10 * (ieScore / 10)` using `REGIONAL_SCORES[id][0]`.
- **Final Score:** `clamp(1, 98, round(frameFit * selectivity * distinctBonus * regFactor * 97))`

## 4. Match Bands & Presentation

- `90+`: `ELITE OVERLAP` · `80–89`: `STRONG FIT` · `68–79`: `SOLID MATCH` · `<68`: `PLAYABLE FIT`
- `rankSportsV2()` scores all positional profiles; `renderDeck()` collapses duplicate positions per sport (showing `+N position(s)` badges) unless the user is actively searching, and `openDetail()` renders clickable `.pos-switcher` pills for multi-position sports.
