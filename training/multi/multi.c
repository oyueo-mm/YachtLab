// AI-MULTI-1: 3- and 4-player Yacht (YachtLab-12) research harness.
//
//   build <out.bin>                     Build the DP Expert future-score PMF table (and V, mean, var)
//   sim <table.bin> key=value ...       Run paired N-player games and print JSON statistics
//
// Rules: 12 categories, upper bonus +35 at 63 (same kernel as training/dp/solve.cpp).
// Policies see only scorecards and their own current dice; nothing reads the dice RNG (D-004).
// The 1:1 product AI is untouched: this is a separate research binary.
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifdef _OPENMP
#include <omp.h>
#endif
#include "../dp/kernel.h"

#define NS (4096 * 64)
#define SMAX 400 /* score axis; max final total is 323 */
#define MAXP 6

/* ---------------- kernel helpers ---------------- */
static double transD[210][252]; /* outcome distribution after holding partial multiset h */
static int hsize[462];
static int maxPts[12];

static void kernel_init(void) {
  memset(hsize, 0, sizeof hsize);
  for (int h = 0; h < 210; h++)
    for (int f = 0; f < 6; f++) {
      int c = children[h][f];
      if (c <= h) { fprintf(stderr, "kernel order assumption broken\n"); exit(1); }
      hsize[c] = hsize[h] + 1;
    }
  memset(transD, 0, sizeof transD);
  for (int h = 209; h >= 0; h--)
    for (int f = 0; f < 6; f++) {
      int c = children[h][f];
      if (c >= 210) transD[h][c - 210] += 1.0 / 6;
      else for (int o = 0; o < 252; o++) transD[h][o] += transD[c][o] / 6;
    }
  for (int c = 0; c < 12; c++) { maxPts[c] = 0; for (int d = 0; d < 252; d++) if (points[d][c] > maxPts[c]) maxPts[c] = points[d][c]; }
}
static inline int upper_left_max(int mask) { int m = 0; for (int c = 0; c < 6; c++) if (mask & (1 << c)) m += 5 * (c + 1); return m; }
static inline int canon_u(int mask, int u) { return (u < 63 && u + upper_left_max(mask) < 63) ? 63 : u; }
static inline int bonus_of(int u, int c, int p) { return (c < 6 && u < 63 && u + p >= 63) ? 35 : 0; }
static inline int next_u(int u, int c, int p) { return c < 6 ? (u + p > 63 ? 63 : u + p) : u; }
static int maxF(int mask, int u) {
  int m = 0, up = 0;
  for (int c = 0; c < 12; c++) if (mask & (1 << c)) { m += maxPts[c]; if (c < 6) up = 1; }
  return m + ((up && u < 63) ? 35 : 0);
}

/* ---------------- turn solver ---------------- */
typedef struct {
  double stop[252]; signed char cat[252];
  double e1[462], v1[252]; short p1[252]; /* one reroll left */
  double e2[462], v2[252]; short p2[252]; /* two rerolls left */
} Turn;

static void chance(const double *full, double *e) {
  for (int d = 0; d < 252; d++) e[210 + d] = full[d];
  for (int h = 209; h >= 0; h--) { double s = 0; for (int f = 0; f < 6; f++) s += e[children[h][f]]; e[h] = s / 6; }
}
/* leaf[d*12+c] valid for open categories. Tie order matches dpDecision: score (category order) before holds. */
static void solve_turn(const double *leaf, int mask, Turn *T) {
  for (int d = 0; d < 252; d++) {
    double b = -1e300; int bc = -1;
    for (int c = 0; c < 12; c++) if (mask & (1 << c)) { double v = leaf[d * 12 + c]; if (v > b) { b = v; bc = c; } }
    T->stop[d] = b; T->cat[d] = (signed char)bc;
  }
  chance(T->stop, T->e1);
  for (int d = 0; d < 252; d++) {
    double b = T->stop[d]; int bp = -1;
    for (int j = holdOffsets[d]; j < holdOffsets[d + 1]; j++) { int h = held[j]; if (h >= 210) continue; if (T->e1[h] > b) { b = T->e1[h]; bp = h; } }
    T->v1[d] = b; T->p1[d] = (short)bp;
  }
  chance(T->v1, T->e2);
  for (int d = 0; d < 252; d++) {
    double b = T->stop[d]; int bp = -1;
    for (int j = holdOffsets[d]; j < holdOffsets[d + 1]; j++) { int h = held[j]; if (h >= 210) continue; if (T->e2[h] > b) { b = T->e2[h]; bp = h; } }
    T->v2[d] = b; T->p2[d] = (short)bp;
  }
}
static double turn_value(const Turn *T) { double s = 0; for (int d = 0; d < 252; d++) s += probabilities[d] * T->v2[d]; return s; }

/* ---------------- tables ---------------- */
static double *V, *MEAN, *VAR; /* NS each */
static int64_t *OFF; static int16_t *LEN; static float *PM; static int64_t PMN;

static void dp_leaf(int mask, int u, double *leaf) {
  for (int d = 0; d < 252; d++) for (int c = 0; c < 12; c++) if (mask & (1 << c)) {
    int p = points[d][c]; leaf[d * 12 + c] = p + bonus_of(u, c, p) + V[(mask ^ (1 << c)) * 64 + next_u(u, c, p)];
  }
}

/* Distribution over (category, points) at the end of a turn under policy T. */
static void turn_outcomes(const Turn *T, double out[12][51]) {
  double m[252], term[252], hm[210];
  memset(term, 0, sizeof term); memset(out, 0, sizeof(double) * 12 * 51);
  for (int d = 0; d < 252; d++) m[d] = probabilities[d];
  for (int step = 0; step < 2; step++) {
    const short *pk = step == 0 ? T->p2 : T->p1;
    memset(hm, 0, sizeof hm);
    for (int d = 0; d < 252; d++) { if (m[d] == 0) continue; if (pk[d] < 0) term[d] += m[d]; else hm[pk[d]] += m[d]; }
    memset(m, 0, sizeof m);
    for (int h = 0; h < 210; h++) if (hm[h] > 0) for (int o = 0; o < 252; o++) m[o] += hm[h] * transD[h][o];
  }
  for (int d = 0; d < 252; d++) term[d] += m[d];
  for (int d = 0; d < 252; d++) if (term[d] > 0) { int c = T->cat[d]; out[c][points[d][c]] += term[d]; }
}

static double now_s(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }

static void alloc_layout(void) {
  OFF = malloc(sizeof(int64_t) * NS); LEN = malloc(sizeof(int16_t) * NS);
  int64_t o = 0;
  for (int mask = 0; mask < 4096; mask++) {
    for (int u = 0; u < 64; u++) {
      int cu = canon_u(mask, u);
      if (cu != u) continue;
      OFF[mask * 64 + u] = o; LEN[mask * 64 + u] = (int16_t)(maxF(mask, u) + 1); o += LEN[mask * 64 + u];
    }
    for (int u = 0; u < 64; u++) { int cu = canon_u(mask, u); if (cu != u) { OFF[mask * 64 + u] = OFF[mask * 64 + cu]; LEN[mask * 64 + u] = LEN[mask * 64 + cu]; } }
  }
  PMN = o;
}

static int build(const char *outPath) {
  double t0 = now_s();
  alloc_layout();
  V = calloc(NS, sizeof(double)); MEAN = calloc(NS, sizeof(double)); VAR = calloc(NS, sizeof(double));
  PM = calloc(PMN, sizeof(float));
  double *PMd = calloc(PMN, sizeof(double)); /* double precision during the build */
  for (int u = 0; u < 64; u++) PMd[OFF[u]] = 1.0; /* mask 0: future = 0 */
  for (int k = 1; k <= 12; k++) {
    #pragma omp parallel for schedule(dynamic, 4)
    for (int mask = 1; mask < 4096; mask++) {
      if (__builtin_popcount(mask) != k) continue;
      double *leaf = malloc(sizeof(double) * 252 * 12); Turn *T = malloc(sizeof(Turn)); double out[12][51];
      for (int u = 0; u < 64; u++) {
        if (canon_u(mask, u) != u) continue;
        dp_leaf(mask, u, leaf); solve_turn(leaf, mask, T);
        V[mask * 64 + u] = turn_value(T);
        turn_outcomes(T, out);
        double *dst = PMd + OFF[mask * 64 + u]; int L = LEN[mask * 64 + u];
        for (int c = 0; c < 12; c++) for (int p = 0; p <= 50; p++) {
          double pr = out[c][p]; if (pr == 0) continue;
          int cu = next_u(u, c, p), ch = (mask ^ (1 << c)) * 64 + cu, inc = p + bonus_of(u, c, p);
          const double *src = PMd + OFF[ch]; int cl = LEN[ch];
          if (inc + cl > L) { fprintf(stderr, "support overflow\n"); exit(1); }
          for (int f = 0; f < cl; f++) dst[inc + f] += pr * src[f];
        }
      }
      for (int u = 0; u < 64; u++) { int cu = canon_u(mask, u); if (cu != u) V[mask * 64 + u] = V[mask * 64 + cu]; }
      free(leaf); free(T);
    }
  }
  /* moments and checks */
  double maxMeanErr = 0, maxMassErr = 0;
  for (int s = 0; s < NS; s++) {
    const double *p = PMd + OFF[s]; double m0 = 0, m1 = 0, m2 = 0;
    for (int f = 0; f < LEN[s]; f++) { m0 += p[f]; m1 += f * p[f]; m2 += (double)f * f * p[f]; }
    MEAN[s] = m1; VAR[s] = m2 - m1 * m1; if (VAR[s] < 0) VAR[s] = 0;
    if (fabs(m0 - 1) > maxMassErr) maxMassErr = fabs(m0 - 1);
    if (fabs(m1 - V[s]) > maxMeanErr) maxMeanErr = fabs(m1 - V[s]);
  }
  for (int64_t i = 0; i < PMN; i++) PM[i] = (float)PMd[i];
  free(PMd);
  FILE *f = fopen(outPath, "wb");
  fwrite(&PMN, sizeof PMN, 1, f);
  fwrite(V, sizeof(double), NS, f); fwrite(MEAN, sizeof(double), NS, f); fwrite(VAR, sizeof(double), NS, f);
  fwrite(OFF, sizeof(int64_t), NS, f); fwrite(LEN, sizeof(int16_t), NS, f); fwrite(PM, sizeof(float), PMN, f);
  fclose(f);
  char vpath[4096]; snprintf(vpath, sizeof vpath, "%s.V.f64", outPath);
  f = fopen(vpath, "wb"); fwrite(V, sizeof(double), NS, f); fclose(f);
  printf("{\"initialExpectedScore\":%.12f,\"initialStd\":%.6f,\"pmfEntries\":%lld,\"pmfBytesFloat32\":%lld,"
         "\"maxMeanMinusV\":%.3e,\"maxMassError\":%.3e,\"seconds\":%.2f}\n",
         V[4095 * 64], sqrt(VAR[4095 * 64]), (long long)PMN, (long long)PMN * 4, maxMeanErr, maxMassErr, now_s() - t0);
  return 0;
}

static void load(const char *path) {
  FILE *f = fopen(path, "rb"); if (!f) { perror(path); exit(1); }
  if (fread(&PMN, sizeof PMN, 1, f) != 1) exit(1);
  V = malloc(sizeof(double) * NS); MEAN = malloc(sizeof(double) * NS); VAR = malloc(sizeof(double) * NS);
  OFF = malloc(sizeof(int64_t) * NS); LEN = malloc(sizeof(int16_t) * NS); PM = malloc(sizeof(float) * PMN);
  if (fread(V, sizeof(double), NS, f) != NS || fread(MEAN, sizeof(double), NS, f) != NS || fread(VAR, sizeof(double), NS, f) != NS ||
      fread(OFF, sizeof(int64_t), NS, f) != NS || fread(LEN, sizeof(int16_t), NS, f) != NS || fread(PM, sizeof(float), PMN, f) != (size_t)PMN) {
    fprintf(stderr, "bad table\n"); exit(1);
  }
  fclose(f);
}

/* ---------------- RNG (splitmix64, independent of the product LCG) ---------------- */
static inline uint64_t mix64(uint64_t z) { z += 0x9e3779b97f4a7c15ULL; z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL; z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL; return z ^ (z >> 31); }
typedef struct { uint64_t s; } Rng;
static inline uint64_t rnext(Rng *r) { r->s += 0x9e3779b97f4a7c15ULL; uint64_t z = r->s; z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL; z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL; return z ^ (z >> 31); }
static inline int rface(Rng *r) { return (int)(((unsigned __int128)rnext(r) * 6) >> 64); }
static inline double runif(Rng *r) { return (rnext(r) >> 11) * (1.0 / 9007199254740992.0); }
static int roll_from(int h, Rng *r) { while (h < 210) h = children[h][rface(r)]; return h - 210; }

/* ---------------- policies ---------------- */
enum { P_DP, P_RWIN, P_RSHARE, P_RRANK, P_GWIN, P_LAST1, P_LAST3, P_NOISY, P_RWIN2T, P_GRANK, P_RMIX, P_LASTK, P_NPOL };
static const char *PNAME[P_NPOL] = {"dp", "rwin", "rshare", "rrank", "gwin", "last1", "last3", "noisy", "rwin2t", "grank", "rmix", "lastk"};
static int pol_of(const char *s) { for (int i = 0; i < P_NPOL; i++) if (!strcmp(s, PNAME[i])) return i; fprintf(stderr, "unknown policy %s\n", s); exit(1); }

typedef struct { int mask, u, total; } Pl;
typedef struct { int pol; double tau; int twoTurnOpen; int k; } Cfg;

/* Final-score distribution of a player (assumed to continue with DP Expert). gauss: discretised normal. */
static void final_dist(const Pl *p, int gauss, double *out /* SMAX */) {
  memset(out, 0, sizeof(double) * SMAX);
  int s = p->mask * 64 + p->u;
  if (p->mask == 0) { out[p->total] = 1; return; }
  if (!gauss) { const float *q = PM + OFF[s]; for (int f = 0; f < LEN[s]; f++) out[p->total + f] = q[f]; return; }
  double mu = MEAN[s] + p->total, sd = sqrt(VAR[s]); if (sd < 1e-9) { out[(int)lround(mu)] = 1; return; }
  double tot = 0;
  for (int x = 0; x < SMAX; x++) { double a = 0.5 * erfc(-((x + 0.5 - mu) / sd) / M_SQRT2) - 0.5 * erfc(-((x - 0.5 - mu) / sd) / M_SQRT2); out[x] = a; tot += a; }
  for (int x = 0; x < SMAX; x++) out[x] /= tot;
}
/* Utility of finishing with own final total x given opponents' final distributions. */
static void build_G(int util, const Pl *view, int N, int self, int gauss, double *G) {
  double cdfLess[MAXP][SMAX], eq[MAXP][SMAX], gt[MAXP][SMAX]; int k = 0; double dist[SMAX];
  for (int j = 0; j < N; j++) {
    if (j == self) continue;
    final_dist(&view[j], gauss, dist);
    double c = 0;
    for (int x = 0; x < SMAX; x++) { cdfLess[k][x] = c; eq[k][x] = dist[x]; c += dist[x]; gt[k][x] = 1 - c; if (gt[k][x] < 0) gt[k][x] = 0; }
    k++;
  }
  for (int x = 0; x < SMAX; x++) {
    if (util == 0) { double g = 1; for (int j = 0; j < k; j++) g *= cdfLess[j][x]; G[x] = g; }
    else if (util == 1) { /* shared-first credit 1/(1+ties) */
      double poly[MAXP + 1] = {1};
      for (int j = 0; j < k; j++) { for (int t = j + 1; t >= 0; t--) poly[t] = poly[t] * cdfLess[j][x] + (t ? poly[t - 1] * eq[j][x] : 0); }
      double g = 0; for (int t = 0; t <= k; t++) g += poly[t] / (t + 1); G[x] = g;
    } else if (util == 2) { double g = 0; for (int j = 0; j < k; j++) g += gt[j][x]; G[x] = -g; /* -(expected competition rank - 1) */ }
    else { /* mixed: sole-first probability minus 0.1 x expected players above (fixed a priori, not tuned) */
      double w = 1, a = 0; for (int j = 0; j < k; j++) { w *= cdfLess[j][x]; a += gt[j][x]; } G[x] = w - 0.1 * a; }
  }
}
/* H(child, s) = E[G(s + F_child)] with F the DP Expert future score of the child state. */
static double H_eval(int mask, int u, int s, const double *G, int gauss, const double *gcache) {
  int st = mask * 64 + u;
  if (mask == 0) return G[s];
  double v = 0;
  if (!gauss) { const float *q = PM + OFF[st]; int L = LEN[st]; for (int f = 0; f < L; f++) v += q[f] * G[s + f]; }
  else { for (int f = 0; f < SMAX - s; f++) v += gcache[f] * G[s + f]; }
  return v;
}
static void gauss_future(int st, double *out) {
  double mu = MEAN[st], sd = sqrt(VAR[st]), tot = 0;
  for (int x = 0; x < SMAX; x++) {
    if (sd < 1e-9) { out[x] = (x == (int)lround(mu)); tot += out[x]; continue; }
    double a = 0.5 * erfc(-((x + 0.5 - mu) / sd) / M_SQRT2) - 0.5 * erfc(-((x - 0.5 - mu) / sd) / M_SQRT2); out[x] = a; tot += a;
  }
  for (int x = 0; x < SMAX; x++) out[x] /= tot;
}

/* Rank-aware leaf: utility of scoring c from dice d, assuming DP Expert afterwards (one-turn policy improvement). */
static void rank_leaf(const Pl *me, const double *G, int gauss, double *leaf) {
  static __thread double gc[12][64][SMAX]; static __thread unsigned char gcok[12][64];
  double cache[12][51]; unsigned char ok[12][51];
  memset(ok, 0, sizeof ok); if (gauss) memset(gcok, 0, sizeof gcok);
  for (int d = 0; d < 252; d++) for (int c = 0; c < 12; c++) if (me->mask & (1 << c)) {
    int p = points[d][c];
    if (!ok[c][p]) {
      int cm = me->mask ^ (1 << c), cu = canon_u(cm, next_u(me->u, c, p)), s = me->total + p + bonus_of(me->u, c, p);
      if (gauss && !gcok[c][cu]) { gauss_future(cm * 64 + cu, gc[c][cu]); gcok[c][cu] = 1; }
      double h = H_eval(cm, cu, s, G, gauss, gauss ? gc[c][cu] : NULL);
      /* tiny expected-points tie-break so hopeless/locked positions still play sensibly */
      cache[c][p] = h + 1e-9 * (p + bonus_of(me->u, c, p) + V[cm * 64 + cu]);
      ok[c][p] = 1;
    }
    leaf[d * 12 + c] = cache[c][p];
  }
}
/* Two-turn lookahead leaf: value of the next own turn played rank-aware (one-turn leaf), then DP Expert. */
static void rank_leaf_2t(const Pl *me, const double *G, double *leaf) {
  double cache[12][51]; unsigned char ok[12][51]; memset(ok, 0, sizeof ok);
  double *leaf2 = malloc(sizeof(double) * 252 * 12); Turn *T = malloc(sizeof(Turn));
  for (int d = 0; d < 252; d++) for (int c = 0; c < 12; c++) if (me->mask & (1 << c)) {
    int p = points[d][c];
    if (!ok[c][p]) {
      Pl nx = { me->mask ^ (1 << c), canon_u(me->mask ^ (1 << c), next_u(me->u, c, p)), me->total + p + bonus_of(me->u, c, p) };
      if (nx.mask == 0) cache[c][p] = G[nx.total] + 1e-9 * (p + bonus_of(me->u, c, p));
      else { rank_leaf(&nx, G, 0, leaf2); solve_turn(leaf2, nx.mask, T); cache[c][p] = turn_value(T) + 1e-9 * (p + bonus_of(me->u, c, p)); }
      ok[c][p] = 1;
    }
    leaf[d * 12 + c] = cache[c][p];
  }
  free(leaf2); free(T);
}

typedef struct { long dec; double sec; } Cost;

/* Play one turn for player `self`; view[] holds the scorecards this player may see (own entry = live). */
static void take_turn(Pl *me, const Pl *view, int N, int self, const Cfg *cfg, Rng *dice, Rng *noise, Cost *cost) {
  double leaf[252 * 12], G[SMAX]; Turn T;
  int open = __builtin_popcount(me->mask), pol = cfg->pol;
  if (pol == P_LAST1) pol = open <= 1 ? P_RWIN : P_DP;
  if (pol == P_LAST3) pol = open <= 3 ? P_RWIN : P_DP;
  if (pol == P_LASTK) pol = open <= cfg->k ? P_RWIN : P_DP;
  double t0 = cost ? now_s() : 0;
  if (pol == P_DP || pol == P_NOISY) dp_leaf(me->mask, me->u, leaf);
  else {
    int util = (pol == P_RSHARE) ? 1 : (pol == P_RRANK || pol == P_GRANK) ? 2 : pol == P_RMIX ? 3 : 0, gauss = (pol == P_GWIN || pol == P_GRANK);
    build_G(util, view, N, self, gauss, G);
    if (pol == P_RWIN2T && open >= 2 && open <= cfg->twoTurnOpen) rank_leaf_2t(me, G, leaf);
    else rank_leaf(me, G, gauss, leaf);
  }
  solve_turn(leaf, me->mask, &T);
  if (cost) { cost->dec++; cost->sec += now_s() - t0; }
  int d = roll_from(0, dice);
  for (int left = 2; left >= 1; left--) {
    int pick = left == 2 ? T.p2[d] : T.p1[d];
    if (pol == P_NOISY) { /* softmax over DP action values: a weaker, human-like opponent */
      const double *e = left == 2 ? T.e2 : T.e1; double q[64]; int a[64], n = 0; double mx = -1e300;
      for (int c = 0; c < 12; c++) if (me->mask & (1 << c)) { q[n] = leaf[d * 12 + c]; a[n++] = -1 - c; }
      for (int j = holdOffsets[d]; j < holdOffsets[d + 1]; j++) if (held[j] < 210) { q[n] = e[held[j]]; a[n++] = held[j]; }
      for (int i = 0; i < n; i++) if (q[i] > mx) mx = q[i];
      double z = 0; for (int i = 0; i < n; i++) { q[i] = exp((q[i] - mx) / cfg->tau); z += q[i]; }
      double r = runif(noise) * z; int i = 0; while (i < n - 1 && (r -= q[i]) > 0) i++;
      if (a[i] < 0) { int c = -1 - a[i], p = points[d][c]; me->total += p + bonus_of(me->u, c, p); me->u = next_u(me->u, c, p); me->mask ^= 1 << c; return; }
      pick = a[i];
    }
    if (pick < 0) break;
    d = roll_from(pick, dice);
  }
  int c = T.cat[d];
  if (pol == P_NOISY) { /* final category also softmax */
    double q[12]; int a[12], n = 0; double mx = -1e300, z = 0;
    for (int k = 0; k < 12; k++) if (me->mask & (1 << k)) { q[n] = leaf[d * 12 + k]; a[n++] = k; if (q[n - 1] > mx) mx = q[n - 1]; }
    for (int i = 0; i < n; i++) { q[i] = exp((q[i] - mx) / cfg->tau); z += q[i]; }
    double r = runif(noise) * z; int i = 0; while (i < n - 1 && (r -= q[i]) > 0) i++; c = a[i];
  }
  int p = points[d][c];
  me->total += p + bonus_of(me->u, c, p); me->u = canon_u(me->mask ^ (1 << c), next_u(me->u, c, p)); me->mask ^= 1 << c;
}

/* mode 0 = sequential, 1 = simultaneous (decisions see opponents' cards as of the round start). */
static void play(int N, int mode, const Cfg *cfg, uint64_t seed, int *finals, Cost *cost, int costSeat) {
  Pl P[MAXP], S[MAXP];
  for (int i = 0; i < N; i++) P[i] = (Pl){4095, 0, 0};
  for (int r = 0; r < 12; r++) {
    if (mode == 1) memcpy(S, P, sizeof(Pl) * N);
    for (int i = 0; i < N; i++) {
      Rng dice = { mix64(seed ^ mix64((uint64_t)(i * 16 + r) + 0x51ed)) };
      Rng noise = { mix64(seed ^ mix64((uint64_t)(i * 16 + r) + 0xa11ce)) };
      if (mode == 1) { S[i] = P[i]; take_turn(&P[i], S, N, i, &cfg[i], &dice, &noise, i == costSeat ? cost : NULL); }
      else take_turn(&P[i], P, N, i, &cfg[i], &dice, &noise, i == costSeat ? cost : NULL);
    }
  }
  for (int i = 0; i < N; i++) finals[i] = P[i].total;
}

typedef struct { double n, sole, shared, credit, rank, score, score2, hist[MAXP]; } Agg;
typedef struct { double n, s[4], s2[4]; } Diff; /* sole, credit, rank, score */
static void outcome(const int *fin, int N, int seat, double *sole, double *shared, double *credit, double *rank) {
  int above = 0, ties = 0;
  for (int j = 0; j < N; j++) if (j != seat) { if (fin[j] > fin[seat]) above++; else if (fin[j] == fin[seat]) ties++; }
  *rank = 1 + above; *sole = (above == 0 && ties == 0); *shared = (above == 0 && ties > 0); *credit = above == 0 ? 1.0 / (1 + ties) : 0;
}

static int sim(int argc, char **argv) {
  int N = 4, mode = 0; long games = 1000; uint64_t base = 1; double tau = 1.5; int twoTurnOpen = 4; int kk = 3;
  const char *cand = "rwin", *opp = "dp", *basePol = "dp", *label = "";
  load(argv[2]);
  for (int i = 3; i < argc; i++) {
    char *eq = strchr(argv[i], '='); if (!eq) continue; *eq = 0; const char *k = argv[i], *v = eq + 1;
    if (!strcmp(k, "n")) N = atoi(v); else if (!strcmp(k, "mode")) mode = !strcmp(v, "sim");
    else if (!strcmp(k, "games")) games = atol(v); else if (!strcmp(k, "seed")) base = strtoull(v, 0, 0);
    else if (!strcmp(k, "cand")) cand = v; else if (!strcmp(k, "opp")) opp = v; else if (!strcmp(k, "base")) basePol = v;
    else if (!strcmp(k, "tau")) tau = atof(v); else if (!strcmp(k, "two")) twoTurnOpen = atoi(v); else if (!strcmp(k, "k")) kk = atoi(v); else if (!strcmp(k, "label")) label = v;
  }
  if (N < 2 || N > MAXP) { fprintf(stderr, "n out of range\n"); return 1; }
  Agg A = {0}, B = {0}; Diff D = {0}; double seatN[MAXP] = {0}, seatA[MAXP] = {0}, seatB[MAXP] = {0};
  Cost CA = {0}; double t0 = now_s();
  #pragma omp parallel
  {
    Agg a = {0}, b = {0}; Diff dd = {0}; double sn[MAXP] = {0}, sa[MAXP] = {0}, sb[MAXP] = {0}; Cost ca = {0};
    #pragma omp for schedule(dynamic, 16)
    for (long g = 0; g < games; g++) {
      int seat = (int)(g % N); uint64_t seed = mix64(base * 0x100000001b3ULL + (uint64_t)g);
      Cfg ca_[MAXP], cb_[MAXP];
      for (int i = 0; i < N; i++) { ca_[i] = cb_[i] = (Cfg){pol_of(opp), tau, twoTurnOpen, kk}; }
      ca_[seat].pol = pol_of(cand); cb_[seat].pol = pol_of(basePol);
      int fa[MAXP], fb[MAXP]; play(N, mode, ca_, seed, fa, &ca, seat); play(N, mode, cb_, seed, fb, NULL, -1);
      double x[4], y[4], sh;
      outcome(fa, N, seat, &x[0], &sh, &x[1], &x[2]); x[3] = fa[seat];
      a.n++; a.sole += x[0]; a.shared += sh; a.credit += x[1]; a.rank += x[2]; a.score += x[3]; a.score2 += x[3] * x[3]; a.hist[(int)x[2] - 1]++;
      outcome(fb, N, seat, &y[0], &sh, &y[1], &y[2]); y[3] = fb[seat];
      b.n++; b.sole += y[0]; b.shared += sh; b.credit += y[1]; b.rank += y[2]; b.score += y[3]; b.score2 += y[3] * y[3]; b.hist[(int)y[2] - 1]++;
      dd.n++; for (int m = 0; m < 4; m++) { double z = x[m] - y[m]; dd.s[m] += z; dd.s2[m] += z * z; }
      sn[seat]++; sa[seat] += x[0]; sb[seat] += y[0];
    }
    #pragma omp critical
    {
      A.n += a.n; A.sole += a.sole; A.shared += a.shared; A.credit += a.credit; A.rank += a.rank; A.score += a.score; A.score2 += a.score2;
      B.n += b.n; B.sole += b.sole; B.shared += b.shared; B.credit += b.credit; B.rank += b.rank; B.score += b.score; B.score2 += b.score2;
      for (int i = 0; i < MAXP; i++) { A.hist[i] += a.hist[i]; B.hist[i] += b.hist[i]; seatN[i] += sn[i]; seatA[i] += sa[i]; seatB[i] += sb[i]; }
      D.n += dd.n; for (int m = 0; m < 4; m++) { D.s[m] += dd.s[m]; D.s2[m] += dd.s2[m]; }
      CA.dec += ca.dec; CA.sec += ca.sec;
    }
  }
  const char *mn[4] = {"sole", "credit", "rank", "score"};
  printf("{\"label\":\"%s\",\"n\":%d,\"mode\":\"%s\",\"candPolicy\":\"%s\",\"basePolicy\":\"%s\",\"opp\":\"%s\",\"tau\":%g,\"two\":%d,\"k\":%d,\"seed\":%llu,\"games\":%ld,",
         label, N, mode ? "sim" : "seq", cand, basePol, opp, tau, twoTurnOpen, kk, (unsigned long long)base, games);
  Agg *G2[2] = {&A, &B}; const char *gn[2] = {"cand", "baseline"};
  for (int k = 0; k < 2; k++) {
    Agg *g = G2[k]; double n = g->n, mu = g->score / n;
    printf("\"%s\":{\"sole\":%.6f,\"shared\":%.6f,\"credit\":%.6f,\"rank\":%.6f,\"score\":%.4f,\"scoreSd\":%.4f,\"rankDist\":[", gn[k], g->sole / n, g->shared / n, g->credit / n, g->rank / n, mu, sqrt(g->score2 / n - mu * mu));
    for (int i = 0; i < N; i++) printf("%s%.6f", i ? "," : "", g->hist[i] / n);
    printf("]},");
  }
  printf("\"diff\":{");
  for (int m = 0; m < 4; m++) { double n = D.n, mu = D.s[m] / n, sd = sqrt((D.s2[m] / n - mu * mu) * n / (n - 1)); printf("%s\"%s\":{\"mean\":%.6f,\"se\":%.6f}", m ? "," : "", mn[m], mu, sd / sqrt(n)); }
  printf("},\"bySeat\":[");
  for (int i = 0; i < N; i++) printf("%s{\"games\":%.0f,\"candSole\":%.6f,\"baseSole\":%.6f}", i ? "," : "", seatN[i], seatA[i] / seatN[i], seatB[i] / seatN[i]);
  printf("],\"candTurnMs\":%.4f,\"wallSec\":%.1f}\n", CA.dec ? 1000 * CA.sec / CA.dec : 0, now_s() - t0);
  return 0;
}

/* Print the first-turn decision (policy picks) for a fixed state: used by the JS agreement check. */
static int policy_dump(int argc, char **argv) {
  load(argv[2]); int mask = atoi(argv[3]), u = atoi(argv[4]);
  double leaf[252 * 12]; Turn T; dp_leaf(mask, u, leaf); solve_turn(leaf, mask, &T);
  printf("{\"value\":%.12f,\"cat\":[", turn_value(&T));
  for (int d = 0; d < 252; d++) printf("%s%d", d ? "," : "", T.cat[d]);
  printf("],\"p1\":["); for (int d = 0; d < 252; d++) printf("%s%d", d ? "," : "", T.p1[d]);
  printf("],\"p2\":["); for (int d = 0; d < 252; d++) printf("%s%d", d ? "," : "", T.p2[d]);
  printf("]}\n"); return 0;
}

/* Exact rank metrics of an all-DP-Expert table at the start (independent players, exact PMFs). */
static int exact_dp_table(int argc, char **argv) {
  load(argv[2]);
  double f[SMAX] = {0}; Pl p = {4095, 0, 0}; final_dist(&p, 0, f);
  double cdf[SMAX], c = 0; for (int x = 0; x < SMAX; x++) { c += f[x]; cdf[x] = c; }
  printf("{\"meanFinal\":%.9f,\"sdFinal\":%.6f", MEAN[4095 * 64], sqrt(VAR[4095 * 64]));
  for (int N = 2; N <= 4; N++) {
    double sole = 0, credit = 0, rank = 0;
    for (int x = 0; x < SMAX; x++) {
      double less = x ? cdf[x - 1] : 0, eqp = f[x];
      sole += f[x] * pow(less, N - 1);
      double cr = 0; for (int k = 0; k <= N - 1; k++) { double comb = 1; for (int i = 0; i < k; i++) comb = comb * (N - 1 - i) / (i + 1); cr += comb * pow(eqp, k) * pow(less, N - 1 - k) / (k + 1); }
      credit += f[x] * cr; rank += f[x] * (1 + (N - 1) * (1 - cdf[x]));
    }
    printf(",\"n%d\":{\"sole\":%.6f,\"credit\":%.6f,\"rank\":%.6f}", N, sole, credit, rank);
  }
  printf("}\n"); return 0;
}

/* Light (mobile) asset: variance of the DP Expert future score, Float32 LE [mask*64+u]. */
static int export_var(int argc, char **argv) {
  load(argv[2]); float *v = malloc(sizeof(float) * NS); for (int s = 0; s < NS; s++) v[s] = (float)VAR[s];
  FILE *f = fopen(argv[3], "wb"); fwrite(v, sizeof(float), NS, f); fclose(f); return 0;
}

/* decide <table> <util 0=win 1=share 2=rank 3=mix> <gauss 0/1> mask u total [mask u total]... : rank-aware turn plan. */
static int decide(int argc, char **argv) {
  load(argv[2]); int util = atoi(argv[3]), gauss = atoi(argv[4]); Pl P[MAXP]; int N = 0;
  for (int i = 5; i + 2 < argc && N < MAXP; i += 3) P[N++] = (Pl){atoi(argv[i]), atoi(argv[i + 1]), atoi(argv[i + 2])};
  double G[SMAX], leaf[252 * 12]; Turn T; build_G(util, P, N, 0, gauss, G); rank_leaf(&P[0], G, gauss, leaf); solve_turn(leaf, P[0].mask, &T);
  printf("{\"value\":%.12f,\"cat\":[", turn_value(&T));
  for (int d = 0; d < 252; d++) printf("%s%d", d ? "," : "", T.cat[d]);
  printf("],\"p1\":["); for (int d = 0; d < 252; d++) printf("%s%d", d ? "," : "", T.p1[d]);
  printf("],\"p2\":["); for (int d = 0; d < 252; d++) printf("%s%d", d ? "," : "", T.p2[d]);
  printf("]}\n"); return 0;
}

int main(int argc, char **argv) {
  kernel_init();
  if (argc >= 8 && !strcmp(argv[1], "decide")) return decide(argc, argv);
  if (argc >= 4 && !strcmp(argv[1], "export-var")) return export_var(argc, argv);
  if (argc >= 3 && !strcmp(argv[1], "build")) return build(argv[2]);
  if (argc >= 3 && !strcmp(argv[1], "sim")) return sim(argc, argv);
  if (argc >= 5 && !strcmp(argv[1], "policy")) return policy_dump(argc, argv);
  if (argc >= 3 && !strcmp(argv[1], "exact")) return exact_dp_table(argc, argv);
  fprintf(stderr, "usage: multi build <out> | sim <table> k=v... | policy <table> mask u | exact <table>\n");
  return 2;
}
