/* =============================================
   formes.js — FORMES DES ESPÈCES, recopiées telles quelles du site (ne pas modifier ici)
   Sources : js/index/28-3d-illustrations.js, 33-3d-posidonie.js et 20-3d-nature.js du site (30/12/2026).
   Seul changement : l'adresse des dessins (./naturaliste/).
   ============================================= */
    var V3D_ILLU_EPAISSEUR = 0.55;     /* gonflement des silhouettes (0.3 = plat, 0.8 = rond) */
    var V3D_ILLU_DEF = 512;            /* largeur des textures, en pixels */
    var v3dIlluCache = {};
    function v3dIlluImage(nom) {
        if (v3dIlluCache[nom]) return v3dIlluCache[nom];
        v3dIlluCache[nom] = new Promise(function(ok, ko) {
            var im = new Image();
            im.onload = function() {
                var w = Math.min(V3D_ILLU_DEF, im.naturalWidth), h = Math.round(w * im.naturalHeight / im.naturalWidth);
                var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
                var cx = cv.getContext('2d', { willReadFrequently: true });
                cx.drawImage(im, 0, 0, w, h);
                var d = cx.getImageData(0, 0, w, h), px = d.data, n = w * h;
                var masque = new Uint8Array(n);
                for (var i = 0; i < n; i++) masque[i] = px[i * 4 + 3] > 110 ? 1 : 0;
                /* couleurs de bord recopiées dans le transparent (8 passes) : les mipmaps ne foncent plus le contour */
                var connu = new Uint8Array(n);
                for (i = 0; i < n; i++) connu[i] = px[i * 4 + 3] > 8 ? 1 : 0;
                for (var pass = 0; pass < 8; pass++) {
                    var neuf = [];
                    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
                        var k = y * w + x; if (connu[k]) continue;
                        var r = 0, g = 0, b = 0, c = 0;
                        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
                            var xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                            var q = yy * w + xx; if (!connu[q]) continue;
                            r += px[q * 4]; g += px[q * 4 + 1]; b += px[q * 4 + 2]; c++;
                        }
                        if (c) neuf.push(k, r / c, g / c, b / c);
                    }
                    for (var j = 0; j < neuf.length; j += 4) { var kk = neuf[j]; px[kk * 4] = neuf[j + 1]; px[kk * 4 + 1] = neuf[j + 2]; px[kk * 4 + 2] = neuf[j + 3]; connu[kk] = 1; }
                    if (!neuf.length) break;
                }
                cx.putImageData(d, 0, 0);
                ok({ toile: cv, w: w, h: h, masque: masque });
            };
            im.onerror = function() { delete v3dIlluCache[nom]; ko(new Error('illustration ' + nom)); };
            im.src = './naturaliste/' + nom + '.webp?v=2';
        });
        return v3dIlluCache[nom];
    }
    function v3dIlluDistance(m, w, h) {
        var D = new Float32Array(w * h), G = 1e9, x, y, k;
        for (k = 0; k < w * h; k++) D[k] = m[k] ? G : 0;
        for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
            k = y * w + x; if (!D[k]) continue;
            var v = D[k];
            if (x > 0) v = Math.min(v, D[k - 1] + 1); else v = Math.min(v, 1);
            if (y > 0) v = Math.min(v, D[k - w] + 1); else v = Math.min(v, 1);
            if (x > 0 && y > 0) v = Math.min(v, D[k - w - 1] + 1.414);
            if (x < w - 1 && y > 0) v = Math.min(v, D[k - w + 1] + 1.414);
            D[k] = v;
        }
        for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) {
            k = y * w + x; if (!D[k]) continue;
            var u = D[k];
            if (x < w - 1) u = Math.min(u, D[k + 1] + 1); else u = Math.min(u, 1);
            if (y < h - 1) u = Math.min(u, D[k + w] + 1); else u = Math.min(u, 1);
            if (x < w - 1 && y < h - 1) u = Math.min(u, D[k + w + 1] + 1.414);
            if (x > 0 && y < h - 1) u = Math.min(u, D[k + w - 1] + 1.414);
            D[k] = u;
        }
        return D;
    }
    function v3dIlluSilhouette(THREE, img, gonfle, nx, nyFixe) {
        var w = img.w, h = img.h, L = Math.max(w, h), W = w / L, H = h / L;
        var D = v3dIlluDistance(img.masque, w, h), dmax = 0;
        for (var k = 0; k < D.length; k++) if (D[k] > dmax) dmax = D[k];
        nx = nx || 64;
        var ny = nyFixe || Math.max(10, Math.round(nx * h / w));
        /* COQUES JOINTIVES : l'épaisseur s'annule une case AVANT le bord du dessin. Sinon, entre deux
           points de la grille, les deux faces restaient écartées là où le dessin est découpé : une
           bande de vide se voyait au milieu du poisson vu par la tranche. */
        var marge = 1.25 * w / nx;
        var pos = [], uv = [], idx = [], dedans = [];
        function echant(u, v) {
            var x = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1)))), y = Math.min(h - 1, Math.max(0, Math.round(v * (h - 1))));
            return y * w + x;
        }
        /* demi-épaisseur : profil arrondi, max au centre du corps */
        var Tmax = (gonfle || V3D_ILLU_EPAISSEUR) * dmax / L;
        for (var face = 0; face < 2; face++) {
            var sgn = face ? -1 : 1;
            for (var j = 0; j <= ny; j++) for (var i = 0; i <= nx; i++) {
                var u = i / nx, v = j / ny, q = echant(u, v), d = img.masque[q] ? Math.max(0, D[q] - marge) / Math.max(1, dmax - marge) : 0;
                if (face === 0) dedans.push(img.masque[q]);
                var t = Tmax * Math.sqrt(Math.max(0, d)) * (1 - 0.15 * d);
                pos.push((u - 0.5) * W, sgn * t, (0.5 - v) * H);
                uv.push(u, 1 - v);
            }
        }
        var lg = nx + 1, base = (nx + 1) * (ny + 1);
        for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
            var a = j * lg + i, b = a + 1, c = a + lg, e = c + 1;
            if (!(dedans[a] || dedans[b] || dedans[c] || dedans[e])) continue;
            idx.push(a, c, b, b, c, e);                                    /* face avant (+Y) */
            idx.push(base + a, base + b, base + c, base + b, base + e, base + c);   /* face arrière (−Y) */
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeBoundingSphere();
        return { geo: g, W: W, H: H };
    }
    function v3dIlluTeintes(img) {
        var w = img.w, h = img.h, d = img.toile.getContext('2d').getImageData(0, 0, w, h).data, m = img.masque;
        var y0 = h, y1 = -1;
        for (var k = 0; k < w * h; k++) if (m[k]) { var yy = (k / w) | 0; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
        function bande(a, b) {
            var r = 0, g = 0, bl = 0, n = 0, ya = Math.round(y0 + (y1 - y0) * a), yb = Math.round(y0 + (y1 - y0) * b);
            for (var y = ya; y <= yb; y++) for (var x = 0; x < w; x++) { var q = y * w + x; if (!m[q]) continue; r += d[q * 4]; g += d[q * 4 + 1]; bl += d[q * 4 + 2]; n++; }
            return n ? [r / n / 255, g / n / 255, bl / n / 255] : [0.5, 0.5, 0.5];
        }
        return { haut: bande(0, 0.12), milieu: bande(0.35, 0.6), bas: bande(0.85, 1) };
    }
    function v3dMelange(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function v3dOmbre(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }
    function v3dIlluPinceau(THREE) {
        var pos = [], nor = [], col = [], sou = [], idx = [];
        function lin(c) { c = Math.max(0, Math.min(1, c)); return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }   /* couleurs lues dans le dessin = sRGB ; la scène calcule en linéaire */
        function point(p, n, c, s) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(lin(c[0]), lin(c[1]), lin(c[2])); sou.push(s || 0); return pos.length / 3 - 1; }
        function norme(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
        function vect(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
        return {
            point: point, tri: function(a, b, c) { idx.push(a, b, c); },
            /* P : points de l'axe ; rayon(k), couleur(k), souple(k) : fonctions de k = 0 (pied) à 1 (bout) ; nc : nombre de côtés */
            tube: function(P, nc, rayon, couleur, souple, grumeau) {   /* grumeau() : petit relief irrégulier, sommet par sommet */
                var n = P.length, d = norme([P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]]), u = norme(vect(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), avant = null;
                for (var i = 0; i < n; i++) {
                    var a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], k = i / (n - 1), r = rayon(k), c = couleur(k), s = souple ? souple(k) : 0, rang = [];
                    d = norme([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
                    var pu = u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; u = norme([u[0] - d[0] * pu, u[1] - d[1] * pu, u[2] - d[2] * pu]);   /* repère transporté : pas de torsion */
                    var v = vect(d, u);
                    for (var q = 0; q < nc; q++) {
                        var g = q / nc * Math.PI * 2, cg = Math.cos(g), sg = Math.sin(g), m = [u[0] * cg + v[0] * sg, u[1] * cg + v[1] * sg, u[2] * cg + v[2] * sg];
                        var j = grumeau ? grumeau() : 1, rj = r * j; rang.push(point([P[i][0] + m[0] * rj, P[i][1] + m[1] * rj, P[i][2] + m[2] * rj], m, grumeau ? [c[0] * j, c[1] * j, c[2] * j] : c, s));
                    }
                    if (avant) for (q = 0; q < nc; q++) { var q2 = (q + 1) % nc; idx.push(avant[q], avant[q2], rang[q2], avant[q], rang[q2], rang[q]); }
                    avant = rang;
                }
                var bout = point([P[n - 1][0] + d[0] * rayon(1), P[n - 1][1] + d[1] * rayon(1), P[n - 1][2] + d[2] * rayon(1)], d, couleur(1), souple ? souple(1) : 0);
                for (q = 0; q < nc; q++) idx.push(avant[q], avant[(q + 1) % nc], bout);
            },
            geo: function() {
                var g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
                g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSouple', new THREE.Float32BufferAttribute(sou, 1));
                g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox();
                return g;
            }
        };
    }
    function v3dIlluHasard(g) { return function() { g = (g * 16807) % 2147483647; return g / 2147483647; }; }   /* toujours la même forme */
    function v3dIlluModele(g) { var b = g.boundingBox; return { geo: g, W: Math.max(b.max.x - b.min.x, b.max.y - b.min.y), H: b.max.z, modele: true }; }
    function v3dIlluOursin(THREE, img, loin) {   /* loin : version simple, vue de loin (NIVEAUX) */
        var T = v3dIlluTeintes(img), B = v3dIlluPinceau(THREE), al = v3dIlluHasard(71), rb = 0.235, cz = 0.23, ap = 0.72;
        var corps = v3dOmbre(T.milieu, 0.55), clair = v3dMelange(T.haut, [0.52, 0.42, 0.50], 0.38);
        var NL = loin ? 5 : 9, NA = loin ? 10 : 18, R = [];
        for (var i = 0; i <= NL; i++) { R.push([]); for (var j = 0; j <= NA; j++) { var th = i / NL * Math.PI, ph = j / NA * Math.PI * 2, n = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]; R[i].push(B.point([n[0] * rb, n[1] * rb, cz + n[2] * rb * ap], n, corps)); } }
        for (i = 0; i < NL; i++) for (j = 0; j < NA; j++) { B.tri(R[i][j], R[i + 1][j], R[i + 1][j + 1]); B.tri(R[i][j], R[i + 1][j + 1], R[i][j + 1]); }
        function semer(N, lmin, lmax, r0, desordre, nc) {
            for (var k = 0; k < N; k++) {
                var c = 1 - 2 * (k + 0.5) / N, s = Math.sqrt(1 - c * c), a = k * 2.399963 + al() * 0.25; if (c < -0.5) continue;
                var d = [s * Math.cos(a), s * Math.sin(a), c], L = lmin + (lmax - lmin) * Math.pow(al(), 0.7), p = [d[0] * rb * 0.94, d[1] * rb * 0.94, cz + d[2] * rb * ap * 0.94];
                if (c < 0) L *= 1 + c * 0.7;                        /* dessous : plus courts, ils portent l'oursin */
                var e = [d[0] + (al() - 0.5) * desordre, d[1] + (al() - 0.5) * desordre, d[2] * (c < 0 ? 0.55 : 0.92) + (al() - 0.5) * desordre], l = Math.hypot(e[0], e[1], e[2]);
                var m = 0.8 + al() * 0.4, P = (loin ? [0, 1] : [0, 0.12, 0.6, 1]).map(function(t) { return [p[0] + e[0] / l * L * t, p[1] + e[1] / l * L * t, Math.max(0.004, p[2] + e[2] / l * L * t)]; });
                B.tube(P, nc, function(t) { return r0 * (t < 0.2 ? 0.8 + t * 1.6 : 1.12 * (1 - t) + 0.10); }, function(t) { return v3dOmbre(v3dMelange(corps, clair, Math.pow(t, 0.8)), (0.35 + 0.75 * Math.pow(t, 0.6)) * m); });
            }
        }
        if (loin) semer(190, 0.17, 0.285, 0.0165, 0.34, 3);
        else { semer(330, 0.17, 0.285, 0.0125, 0.34, 4); semer(260, 0.05, 0.10, 0.007, 0.5, 3); }
        return v3dIlluModele(B.geo());
    }
    function v3dIlluAnemone(THREE, img) {
        var T = v3dIlluTeintes(img), B = v3dIlluPinceau(THREE), al = v3dIlluHasard(29), rc = 0.15, hc = 0.09;
        var base = v3dOmbre(v3dMelange(T.milieu, T.bas, 0.35), 0.72), milieu = v3dMelange(T.milieu, T.haut, 0.35), pale = v3dMelange(T.haut, [0.86, 0.78, 0.62], 0.45), violet = [0.56, 0.32, 0.66];
        B.tube([[0, 0, -0.03], [0, 0, 0.03], [0, 0, hc * 0.8], [0, 0, hc]], 16, function(t) { return rc * (1.05 - 0.15 * t); }, function() { return base; });
        var N = 150;
        for (var k = 0; k < N; k++) {
            var f = Math.sqrt((k + 0.5) / N), a = k * 2.399963, L = 0.40 + 0.20 * al() - 0.10 * (1 - f), p = [rc * f * 0.95 * Math.cos(a), rc * f * 0.95 * Math.sin(a), hc * (1.05 - 0.25 * f * f)];
            var el = 0.12 + 1.0 * f + (al() - 0.5) * 0.35, plie = 0.35 + 0.9 * al(), az = a + (al() - 0.5) * 0.5, onde = (al() - 0.5) * 2.6, ph = al() * 6.28, ns = 10, P = [p], m = 0.82 + al() * 0.34;
            for (var s = 1; s <= ns; s++) {
                var t = s / ns, e = el + plie * t * t * (0.4 + f) + 0.28 * Math.sin(t * 5 + ph) * t, z = az + onde * t * t * 0.6 + 0.3 * Math.sin(t * 6 + ph * 2) * t, q = P[s - 1];
                /* il ne rentre pas dans le fond : il s'y couche */
                P.push([q[0] + Math.sin(e) * Math.cos(z) * L / ns, q[1] + Math.sin(e) * Math.sin(z) * L / ns, Math.max(0.025 + 0.02 * f, q[2] + Math.cos(e) * L / ns)]);
            }
            B.tube(P, 5, function(t) { return 0.0165 * (1 - 0.62 * t) * (t > 0.93 ? 1.12 : 1); },
                function(t) { var c = t < 0.45 ? v3dMelange(base, milieu, t / 0.45) : v3dMelange(milieu, pale, (t - 0.45) / 0.55); return v3dOmbre(t > 0.9 ? violet : c, (0.5 + 0.5 * Math.min(1, t * 2.2)) * m); },
                function(t) { return t * t; });
        }
        return v3dIlluModele(B.geo());
    }
    function v3dIlluEventail(THREE, img) {
        var w = img.w, h = img.h, L = Math.max(w, h), W = w / L, H = h / L, y0 = h, som = 0, nb = 0, x, y, k;
        for (y = h - 1; y >= 0 && y0 === h; y--) for (x = 0; x < w; x++) if (img.masque[y * w + x]) { y0 = y; break; }
        for (y = Math.max(0, y0 - Math.round(h * 0.04)); y <= y0; y++) for (x = 0; x < w; x++) if (img.masque[y * w + x]) { som += x; nb++; }
        var pied = ((nb ? som / nb : w / 2) / (w - 1) - 0.5) * W, bas = (0.5 - y0 / (h - 1)) * H, N = 8, pos = [], uv = [], sou = [], idx = [];
        [[0, 1, 1, 0.55], [Math.PI * 0.46, -1, 0.86, -0.48]].forEach(function(e) {   /* [rotation, miroir, taille, courbure] */
            var c = Math.cos(e[0]), s = Math.sin(e[0]), d = pos.length / 3;
            for (var j = 0; j <= N; j++) for (var i = 0; i <= N; i++) {
                var X = ((i / N - 0.5) * W - pied) * e[1] * e[2], Z = ((0.5 - j / N) * H - bas) * e[2], Y = e[3] * X * X + e[3] * 0.25 * Z * Z;
                pos.push(X * c - Y * s, X * s + Y * c, Z); uv.push(i / N, 1 - j / N); sou.push(0.5 * Z * Z);
            }
            for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
                var a = d + j * (N + 1) + i, b = a + 1, q = a + N + 1;
                if (e[1] < 0) idx.push(a, b, q, b, q + 1, q); else idx.push(a, q, b, b, q, q + 1);
            }
        });
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('aSouple', new THREE.Float32BufferAttribute(sou, 1)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
        /* rameaux ronds : pente de l'épaisseur (distance au bord), lue comme une image de reliefs */
        var D = v3dIlluDistance(img.masque, w, h), E = new Float32Array(w * h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        for (k = 0; k < w * h; k++) E[k] = Math.sqrt(Math.min(D[k], 9) * 9);
        var cx = cv.getContext('2d'), im = cx.createImageData(w, h);
        for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
            k = y * w + x; var gx = 0, gy = 0;
            for (var t = -2; t <= 2; t++) {
                var ya = Math.max(0, Math.min(h - 1, y + t)), xa = Math.max(0, Math.min(w - 1, x + t));
                gx += E[ya * w + Math.max(0, x - 2)] - E[ya * w + Math.min(w - 1, x + 2)]; gy += E[Math.min(h - 1, y + 2) * w + xa] - E[Math.max(0, y - 2) * w + xa];
            }
            gx *= 0.06; gy *= 0.06; var l = Math.sqrt(gx * gx + gy * gy + 1);
            im.data[k * 4] = 127.5 + 127.5 * gx / l; im.data[k * 4 + 1] = 127.5 + 127.5 * gy / l; im.data[k * 4 + 2] = 127.5 + 127.5 / l; im.data[k * 4 + 3] = 255;
        }
        cx.putImageData(im, 0, 0);
        return { geo: g, W: W, H: H, souple: true, bosses: cv };
    }
    function v3dIlluBoule(THREE, img) {
        var w = img.w, h = img.h, m = img.masque, x0 = w, x1 = -1, y0 = h, y1 = -1, x, y;
        for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        /* carré pris SOUS le creux du dessin (sinon le fond sombre du creux revenait en bande autour de la boule) */
        var cote = Math.round(Math.min(x1 - x0, y1 - y0) * 0.30), cx = Math.round((x0 + x1) / 2 - cote / 2), cy = Math.round(y0 + (y1 - y0) * 0.68 - cote / 2);
        var T = 256, cv = document.createElement('canvas'); cv.width = T; cv.height = T;
        /* le carré est pris avec une marge de chaque côté : sans elle, le lissage de l'image fonçait
           ses bords, et la répétition en miroir dessinait un fin trait noir autour de la boule */
        var mg = Math.round(cote * 0.06), k = T / cote;
        cv.getContext('2d').drawImage(img.toile, cx - mg, cy - mg, cote + 2 * mg, cote + 2 * mg, -mg * k, -mg * k, T + 2 * mg * k, T + 2 * mg * k);
        var NL = 26, NA = 44, R = 0.5, Hs = 0.42, cz = 0.36, creux = 0.11, thC = 0.5;   /* cz < Hs : le dessous est dans le sol */
        var pos = [], uv = [], col = [], idx = [];
        function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
        for (var i = 0; i <= NL; i++) {
            var th = i / NL * Math.PI, z = cz + Hs * Math.cos(th);
            if (th < thC) z -= creux * Math.pow(1 - th / thC, 2);                 /* creux du sommet */
            var f = 0.96 + 0.06 * Math.cos(th);                                    /* l'ombre vient maintenant de la lumière de la scène */
            if (th < thC) f *= 0.72 + 0.28 * (th / thC);                           /* creux dans l'ombre */
            f = lin(Math.min(1.05, f));
            for (var j = 0; j <= NA; j++) {
                var ph = j / NA * Math.PI * 2;
                pos.push(R * Math.sin(th) * Math.cos(ph), R * Math.sin(th) * Math.sin(ph), z);
                uv.push(j / NA * 4, i / NL * 1.6);   /* nombre PAIR de répétitions en miroir : le tour se referme sans couture */
                col.push(f, f, f);
            }
        }
        for (i = 0; i < NL; i++) for (var j2 = 0; j2 < NA; j2++) {
            var a = i * (NA + 1) + j2, b = a + 1, c = a + NA + 1, d = c + 1;
            idx.push(a, c, b, b, c, d);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        g.computeBoundingSphere();
        return { geo: g, W: 1, H: cz + Hs, toile: cv, miroir: true, ombre: true };
    }
    var V3D_POSI_FEUILLES = [[.06, .1, .72, .1], [.17, 3.3, .86, .3], [.27, .15, 1.0, .5], [.36, 3.0, .98, .65], [.47, -.2, .90, .8], [.58, 3.4, .78, .92], [.10, 1.7, .45, 0]];
    var V3D_POSI_GAINE = [[.5, .4, .13, -1], [.6, 3.5, .15, -1], [.35, 1.9, .11, -1]];
    function v3dPosiPied(THREE, etages, nFeuilles, gaine) {
        var pos = [], f = [], ix = [];
        function profil(s) { return s < .9 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((s - .9) / .1, 2))); }   /* bout arrondi */
        function ajoute(F, E, l) {
            var o = pos.length / 3;
            E.forEach(function(s, i) {
                var w = i === E.length - 1 ? .12 : profil(s);
                [-1, 1].forEach(function(u) { pos.push(u * w * l, s, u * w); f.push(F[0], F[1], F[2], F[3]); });
                if (i) { var a = o + i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
            });
        }
        for (var i = 0; i < nFeuilles; i++) ajoute(V3D_POSI_FEUILLES[i], etages, 1);
        if (gaine) V3D_POSI_GAINE.forEach(function(F) { ajoute(F, [0, .5, 1], 1.9); });
        var g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('aFeuille', new THREE.Float32BufferAttribute(f, 4));
        g.setIndex(ix);
        return g;
    }
    var V3D_GLSL_CAUS = [
        'float v3dCaus(vec2 uv, float temps) {',
        '  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;',
        '  vec2 i = p; float c = 1.0; float inten = 0.005;',
        '  for (int n = 0; n < 4; n++) {',
        '    float t = temps * (1.0 - (3.5 / float(n + 1)));',
        '    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));',
        '    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));',
        '  }',
        '  c /= 4.0; c = 1.17 - pow(c, 1.4);',
        '  return clamp(pow(abs(c), 8.0), 0.0, 1.0);',
        '}'].join('\n');
export { v3dIlluImage, v3dIlluSilhouette, v3dIlluOursin, v3dIlluAnemone, v3dIlluEventail, v3dIlluBoule, v3dPosiPied, V3D_GLSL_CAUS };
