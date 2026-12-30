/* =============================================
   immersion.js — RENDU DE L'ÎLE DANS L'APPLI AR (déc. 2026)
   Reprend le mode immersif du site : lumière et ombres du relief, vagues, lumière dansante, espèces dessinées,
   poissons qui nagent, vraies feuilles de posidonie. Les formes viennent de formes.js (copie du site).

   DIFFÉRENCES AVEC LE SITE, voulues :
     · le téléphone voit l'île ENTIÈRE, de loin : les animaux sont davantage grossis (Ctrl+F : GROSSI_AR) ;
     · on regarde toujours l'eau d'AU-DESSUS : la surface reste légère pour laisser voir le fond (Ctrl+F : EAU_AR) ;
     · les poissons sont placés par la carte graphique, pas par le processeur (occupé à suivre la carte de visite) ;
     · ce qui est long à calculer (ombres, roche à éviter, teinte) est déjà dans organismes_zone3.json et ombres_zone3.bin.
   Repère : celui du modèle, en mètres, Z vers le haut, surface de l'eau à z = 0.
   ============================================= */
import * as THREE from 'three';
import { v3dIlluImage, v3dIlluSilhouette, v3dIlluOursin, v3dIlluAnemone, v3dIlluEventail, v3dIlluBoule, v3dPosiPied, V3D_GLSL_CAUS } from './formes.js?v=2';

/* ---------- RÉGLAGES ---------- */
/* GROSSI_AR (Ctrl+F) — chaque animal a SA taille, multipliée par ceci (le site : 2,2). À la vraie taille, une castagnole ferait
   moins d'un pixel. Tous les poissons ont le même facteur : leurs proportions entre eux sont justes.
   Changer « poisson » : les poissons peuvent toucher la roche (écarts calculés pour 6). */
export const GROSSI_AR = { poisson: 6, Oursin: 5.5, Codium_boule: 3.8, Anemone: 5, Gorgogne: 2.9, _autre: 4 };
export const LUM = { expo: 1.1, ciel: '#cfe9f7', sol: '#0a2a3a', ambiance: 2.2, soleil: '#ffffff', force: 1.5, dir: [40, -30, 85] };   /* ambiance « normale » du site ; expo : 0,85 sur son fond bleu nuit, plus clair ici car on voit l'île dans une pièce éclairée */
/* EAU_AR (Ctrl+F) */
const EAU = { teinte: '#2fb8c8', opacite: 0.22, rasant: 0.42, amplitude: 0.32, longueur: 6, vitesse: 1.6, maille: 5.2, etendue: 1.3 };
const CAUS = { force: 0.30, maille: 3.4 };          /* lumière dansante sur le fond (site : 0,22 et 2,6 m) */
/* 34-3d-poissons.js : caractère de chaque espèce */
const POISSONS = {
  castagnole:   { queue: 0.085, battement: 7.5, ondes: 0.62, repos: 0.75, boucle: 1.5,  allure: 0.42, hauteur: 0.22 },
  girelle:      { queue: 0.085, battement: 8.5, ondes: 1.0,  repos: 0.55, boucle: 1.1,  allure: 0.38, hauteur: 0.16 },
  girelle_paon: { queue: 0.085, battement: 8.5, ondes: 0.95, repos: 0.55, boucle: 1.1,  allure: 0.40, hauteur: 0.18 },
  sar:          { queue: 0.08,  battement: 4.6, ondes: 0.62, repos: 0.85, boucle: 0.8,  allure: 0.32, hauteur: 0.12 },
  serran:       { queue: 0.05,  battement: 4.2, ondes: 0.75, repos: 0.90, boucle: 0.55, allure: 0.20, hauteur: 0.06 },
};
/* 35-3d-realisme.js : lumière et couleurs de chaque espèce */
const ORGANISMES = {
  _tous:        { propre: 0.62, clarte: 0.86, couleurs: 0.92, blancs: 0.35, eclat: 1, filets: 0.35 },
  girelle:      { blancs: 0.55 }, girelle_paon: { couleurs: 0.84, clarte: 0.82, blancs: 0.45 },
  sar:          { blancs: 0.45 }, serran: { blancs: 0.45 }, castagnole: { clarte: 1.25, blancs: 0 },
  codium_boule: { couleurs: 0.88, clarte: 0.92 },
  oursin:       { propre: 0, couleurs: 0.95, blancs: 0.4, eclat: 1.9, filets: 0.5 },
  anemone:      { propre: 0, couleurs: 1.1, blancs: 0.5, eclat: 1.55, filets: 0.5 },
};
const FORMES = {
  castagnole: 'poisson', girelle: 'poisson', girelle_paon: 'poisson', sar: 'poisson', serran: 'poisson',
  oursin: 'oursin', anemone: 'anemone', codium_boule: 'boule', gorgone_blanche: 'eventail',
};

/* ---------- PARTAGÉ PAR TOUS LES MATÉRIAUX ---------- */
/* uScan, uBande : le scanner d'ouverture (index.html). uOeil : place du téléphone, repère du modèle. uCaus : 0 = lumière dansante coupée */
export const U = { uTemps: { value: 0 }, uOeil: { value: new THREE.Vector3(0, -60, 60) }, uCaus: { value: 1 }, uHerbe: { value: 0 },
                   uScan: { value: 1e9 }, uBande: { value: 2.5 } };
const v3 = c => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; };
const sol_ = new THREE.Vector3(...LUM.dir).normalize();
/* même éclairage que la 3D du site : ciel au-dessus, bleu nuit en dessous, soleil */
const COMMUN = `
uniform float uTemps, uCaus, uScan, uBande; uniform vec3 uOeil;
const vec3 SOLEIL = vec3(${sol_.x.toFixed(4)}, ${sol_.y.toFixed(4)}, ${sol_.z.toFixed(4)});
vec3 ambiance(vec3 n) { return mix(${v3(LUM.sol)}, ${v3(LUM.ciel)}, 0.5 + 0.5 * n.z) * ${(LUM.ambiance / Math.PI).toFixed(4)}; }
vec3 direct(vec3 n) { return ${v3(LUM.soleil)} * max(0.0, dot(n, SOLEIL)) * ${(LUM.force / Math.PI).toFixed(4)}; }
${V3D_GLSL_CAUS}
`;
const FIN = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
const SCAN = `
{ float dS = uScan - vP.x; if (dS < 0.0) discard;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.35, 0.95, 1.0), (1.0 - smoothstep(0.0, uBande, dS)) * 0.9); }
`;

/* ---------- LE RELIEF ----------
   La photo, éclairée ; bosses tirées de la photo ; creux et ombres du soleil (ombres_zone3.bin) ; fond sombre sous l'herbier. */
export function matiereRelief(photo) {
  if (photo) photo.anisotropy = 8;
  return new THREE.ShaderMaterial({
    name: 'relief', side: THREE.DoubleSide, uniforms: { ...U, uPhoto: { value: photo } },
    vertexShader: `attribute vec4 aOmbre; uniform mat4 uModele; varying vec3 vP, vN; varying vec2 vU; varying vec3 vO;
void main() { vec4 q = uModele * vec4(position, 1.0); vP = q.xyz; vN = mat3(uModele) * normal; vU = uv; vO = aOmbre.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: COMMUN + `
uniform sampler2D uPhoto; uniform float uHerbe; varying vec3 vP, vN; varying vec2 vU; varying vec3 vO;
void main() {
  vec3 c = texture2D(uPhoto, vU).rgb, n = normalize(vN);
  if (!gl_FrontFacing) { gl_FragColor = vec4(c * 0.45, 1.0); ${FIN} ${SCAN} return; }
  { vec2 e = 1.2 / vec2(textureSize(uPhoto, 0)); vec3 lu = vec3(0.35, 0.45, 0.2);
    vec2 dL = vec2(dot(sqrt(texture2D(uPhoto, vU + vec2(e.x, 0.0)).rgb) - sqrt(texture2D(uPhoto, vU - vec2(e.x, 0.0)).rgb), lu),
                   dot(sqrt(texture2D(uPhoto, vU + vec2(0.0, e.y)).rgb) - sqrt(texture2D(uPhoto, vU - vec2(0.0, e.y)).rgb), lu)) / (2.0 * e);
    vec3 sx = dFdx(vP), sy = dFdy(vP); vec2 ux = dFdx(vU), uy = dFdy(vU); vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
    vec3 g = (dot(dL, ux) * r1 + dot(dL, uy) * r2) * sign(det) / max(abs(det), 1e-9); g *= 0.11; g /= 1.0 + 0.6 * length(g);
    n = normalize(n - (g - n * dot(g, n))); }
  c = mix(c, c * vec3(0.16, 0.27, 0.17) + vec3(0.0015, 0.0045, 0.0015), smoothstep(0.12, 0.80, vO.z) * 0.94 * uHerbe);
  float amb = vO.x, dir = mix(1.0, vO.y, 0.6);
  vec3 l = ambiance(n) * mix(vec3(0.80, 0.97, 1.0), vec3(1.0), amb) * amb * 1.14 + direct(n) * dir * mix(1.0, amb, 0.4);
  gl_FragColor = vec4(c * l, 1.0);
  ${FIN}
  if (uCaus > 0.01) gl_FragColor.rgb += gl_FragColor.rgb * vec3(0.75, 1.0, 1.0) * v3dCaus(vP.xy / ${CAUS.maille.toFixed(2)}, uTemps * 0.6)
     * ${CAUS.force.toFixed(3)} * uCaus * exp(min(0.0, vP.z) * 0.06) * smoothstep(0.05, -0.25, vP.z);
  ${SCAN}
}`,
  });
}
/* uModele : place du maillage dans le repère du modèle (le fichier .glb range ses points dans de petits nombres) */
export function poserRelief(mesh, ombres) {
  mesh.updateMatrix(); mesh.material.uniforms.uModele = { value: mesh.matrix.clone() };
  const n = mesh.geometry.attributes.position.count, bon = ombres && ombres.byteLength === n * 4;
  if (!bon) console.error('ombres_zone3.bin ne correspond pas au relief : ombres coupées');
  const O = bon ? new Uint8Array(ombres) : new Uint8Array(n * 4).map((_, i) => i % 4 < 2 ? 255 : 0);
  mesh.geometry.setAttribute('aOmbre', new THREE.BufferAttribute(O, 4, true));
}
/* Dessus de l'île (colline, arbres, nuage) : même lumière que le relief */
export function matiereDessus() {
  return new THREE.ShaderMaterial({
    name: 'dessus', side: THREE.DoubleSide, uniforms: { ...U }, vertexColors: true,
    vertexShader: `varying vec3 vP, vN, vC; void main() { vP = position; vN = normal; vC = color.rgb; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: COMMUN + `varying vec3 vP, vN, vC;
void main() { vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(vC * (ambiance(n) + direct(n)) * 0.88, 1.0);
  #include <colorspace_fragment>
  ${SCAN} }`,
  });
}

/* ---------- LA SURFACE (Ctrl+F : EAU_AR) ----------
   Vagues et réseau de reflets du site (EAU_REFLETS), vus d'au-dessus : presque transparente quand on regarde vers le bas,
   plus présente de biais. Elle s'estompe en rond, sans bord. */
export function creerEau(centre, demi) {
  const g = new THREE.PlaneGeometry(demi.x * 2 * EAU.etendue, demi.y * 2 * EAU.etendue, 90, 90);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'eau', transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...U, uCentre: { value: centre.clone() } },
    vertexShader: `uniform float uTemps; uniform vec2 uCentre; varying vec3 vP; varying vec2 vU; varying float vH;
float houle(vec2 p, vec2 d, float k, float v, float t) { return sin(dot(p, normalize(d)) * k + t * v); }
void main() {
  vec3 p = position; p.xy += uCentre; vU = uv; vec2 q = p.xy; float t = uTemps * ${EAU.vitesse.toFixed(2)}, k = ${(Math.PI * 2 / EAU.longueur).toFixed(4)};
  vec2 d = q + 1.7 * vec2(sin(q.y * k * 0.31 + t * 0.13), cos(q.x * k * 0.27 - t * 0.11));
  float h = houle(d, vec2(1.0, 0.31), k, 1.0, t) * 0.50 + houle(d, vec2(-0.43, 1.0), k * 1.73, 1.31, t) * 0.32 + houle(d, vec2(0.79, -0.61), k * 0.57, 0.71, t) * 0.45
          + houle(d, vec2(-1.0, -0.17), k * 2.61, 1.83, t) * 0.18;
  h *= 0.65 + 0.35 * sin(q.x * k * 0.13 + t * 0.07) * sin(q.y * k * 0.17 - t * 0.05);
  p.z += h * ${EAU.amplitude.toFixed(2)}; vH = h; vP = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: COMMUN + `varying vec3 vP; varying vec2 vU; varying float vH;
void main() {
  vec2 q = vP.xy / ${EAU.maille.toFixed(2)};
  q += 0.45 * vec2(sin(q.y * 0.53 + uTemps * 0.21), cos(q.x * 0.47 - uTemps * 0.17)) + 0.22 * vec2(sin(q.y * 1.31 - uTemps * 0.33 + 1.7), cos(q.x * 1.17 + uTemps * 0.29));
  float n = clamp(v3dCaus(q, uTemps * 0.55) * 0.75 + v3dCaus(q * 0.37 + vec2(3.1, 7.4), uTemps * 0.35) * 0.55, 0.0, 1.0);
  float bas = abs(normalize(uOeil - vP).z), rasant = 1.0 - smoothstep(0.12, 0.62, bas);
  vec3 c = ${v3(EAU.teinte)} * (1.0 + 0.25 * vH) + vec3(0.62, 0.80, 0.84) * n;
  float bord = 1.0 - smoothstep(0.74, 1.0, length(vU - 0.5) * 2.0);
  gl_FragColor = vec4(min(c, vec3(1.0)), mix(${EAU.opacite.toFixed(2)}, ${EAU.rasant.toFixed(2)}, rasant) * (0.62 + 0.75 * n + 0.18 * vH) * bord);
  #include <colorspace_fragment>
  ${SCAN} }`,
  }));
  m.frustumCulled = false; m.renderOrder = 2; m.name = 'eau';
  return m;
}

/* ---------- LES ESPÈCES ---------- */
const FRAG_ORG = o => COMMUN + `
${o.dessin ? 'uniform sampler2D uDessin;' : ''} ${o.bosses ? 'uniform sampler2D uBosses;' : ''}
varying vec3 vP, vN, vC; varying vec2 vU;
void main() {
  vec3 c = vec3(1.0);
  ${o.dessin ? `vec4 d = texture2D(uDessin, vU); ${o.decoupe ? 'if (d.a < 0.42) discard;' : ''} c = d.rgb;` : ''}
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  ${o.bosses ? `{ vec3 b = texture2D(uBosses, vU).xyz * 2.0 - 1.0, q0 = dFdx(vP), q1 = dFdy(vP); vec2 s0 = dFdx(vU), s1 = dFdy(vU); vec3 q1p = cross(q1, n), q0p = cross(n, q0);
    vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float m = max(dot(T, T), dot(B, B)); m = m == 0.0 ? 0.0 : inversesqrt(m); n = normalize(T * m * b.x + B * m * b.y + n * b.z); }` : ''}
  float L = dot(c, vec3(0.30, 0.55, 0.15));
  c = mix(vec3(L), c, ${o.r.couleurs.toFixed(3)}) * ${o.r.eclat.toFixed(3)} / (1.0 + ${o.r.blancs.toFixed(3)} * L) * vC;
  vec3 l = c * (ambiance(n) + direct(n)), K = vec3(0.30, 0.55, 0.15);
  ${o.r.propre > 0 ? `{ float S = clamp(dot(l, K) / max(0.002, dot(c, K)) / 0.62, 0.35, 1.45); l = c * ${o.r.clarte.toFixed(3)} * mix(S, 1.0, ${o.r.propre.toFixed(3)}); }` : ''}
  if (uCaus > 0.01) l += (l + 0.01) * vec3(0.8, 1.0, 1.0) * v3dCaus((vP.xy + n.xy * 0.05) / 1.1, uTemps * 0.6) * smoothstep(-0.1, 0.7, n.z) * ${o.r.filets.toFixed(3)} * uCaus * exp(min(0.0, vP.z) * 0.06);
  gl_FragColor = vec4(l, 1.0); ${FIN} ${SCAN}
}`;
const texture = (toile, couleur) => { const t = new THREE.CanvasTexture(toile); if (couleur) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const reglage = nom => ({ ...ORGANISMES._tous, ...ORGANISMES[nom] });

/* POISSONS — la formule de nage du site (34-3d-poissons.js, NAGE_LIBRE), écrite deux fois : ici pour la carte graphique,
   et dans placePoisson() pour savoir où est le poisson qu'on touche. Les deux doivent rester identiques. */
/* iA : x y z taille · iB : cap, rayon, sens · iC : hasards · iT : teinte */
const VS_POISSON = R => `
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec3 iT;
uniform float uTemps; varying vec3 vP, vN, vC; varying vec2 vU;
void main() {
  float S = iA.w, g1 = iC.x, g2 = iC.y, g3 = iC.z, r = iB.y, P2 = 6.2831853, cr = cos(iB.x), sr = sin(iB.x), T = uTemps;
  float tt = T * ${R.allure.toFixed(3)} * (0.75 + 0.5 * g3) + g1 * 40.0, an = tt + 0.42 * sin(tt * 0.73 + g2 * 9.0), a1 = 2.0 * an + g3 * P2, a2 = 2.0 * an + g2 * P2;
  float ca = cos(an), sa = sin(an), x = (ca + 0.17 * cos(a1)) * r, y = iB.z * (0.74 * sa + 0.13 * sin(a2)) * r;
  vec2 v = vec2(-sa - 0.34 * sin(a1), iB.z * (0.74 * ca + 0.26 * cos(a2))), w = vec2(-ca - 0.68 * cos(a1), iB.z * (-0.74 * sa - 0.52 * sin(a2)));
  float lv = max(length(v), 0.05), virage = clamp((v.x * w.y - v.y * w.x) / (lv * lv * lv * max(r / S, 0.6)), -0.9, 0.9); vec2 d = -v / lv;
  float cc = d.x * cr - d.y * sr, sc = d.x * sr + d.y * cr, am = tt * 0.61 + g2 * 30.0, nez = ${(R.hauteur * 0.35).toFixed(4)} * cos(am);
  vec3 o = iA.xyz + vec3(x * cr - y * sr, x * sr + y * cr, ${R.hauteur.toFixed(3)} * sin(am) * S);
  float ap = tt * 2.3 + g3 * 20.0, sp = sin(ap), el = 0.5 + 0.5 * sp; el = 1.0 + (0.22 + 0.78 * el * el - 1.0) * ${R.repos.toFixed(3)};
  float ph = T * ${R.battement.toFixed(2)} * (0.85 + 0.3 * g2) + 1.4 * sp + g1 * 60.0, sx = position.x + 0.5;
  vec3 p = position; p.y += ${R.queue.toFixed(3)} * el * (0.14 - 0.4 * sx + 1.26 * sx * sx) * sin(${(R.ondes * Math.PI * 2).toFixed(4)} * sx - ph) - virage * 0.5 * p.x * p.x;
  mat3 M = mat3(cc, sc, -nez, -sc, cc, 0.0, 0.0, 0.0, 1.0);
  vP = o + M * p * S; vN = M * normal; vC = iT; vU = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`;
export function placePoisson(o, T, sortie) {
  const R = o.nage, P2 = Math.PI * 2, tt = T * R.allure * (0.75 + 0.5 * o.g3) + o.g1 * 40, an = tt + 0.42 * Math.sin(tt * 0.73 + o.g2 * 9);
  const x = (Math.cos(an) + 0.17 * Math.cos(2 * an + o.g3 * P2)) * o.r, y = o.sens * (0.74 * Math.sin(an) + 0.13 * Math.sin(2 * an + o.g2 * P2)) * o.r, c = Math.cos(o.cap), s = Math.sin(o.cap);
  return sortie.set(o.bx + x * c - y * s, o.by + x * s + y * c, o.bz + R.hauteur * Math.sin(tt * 0.61 + o.g2 * 30) * o.S);
}
function bancDePoissons(img, nom, liste) {
  const n = liste.length, R = POISSONS[nom], f = n > 300 ? [12, 6] : [40, undefined];   /* 1 933 castagnoles : dessin simple, comme de loin sur le site */
  const src = v3dIlluSilhouette(THREE, img, undefined, f[0], f[1]).geo; src.computeVertexNormals();
  const g = new THREE.InstancedBufferGeometry(); g.setIndex(src.index); ['position', 'uv', 'normal'].forEach(a => g.setAttribute(a, src.attributes[a]));
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4), T = new Float32Array(n * 3);
  liste.forEach((o, i) => { A.set([o.bx, o.by, o.bz, o.S], i * 4); B.set([o.cap, o.r, o.sens, 0], i * 4); C.set([o.g1, o.g2, o.g3, 0], i * 4); T.set(o.teinte, i * 3); });
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
  g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 4)); g.setAttribute('iT', new THREE.InstancedBufferAttribute(T, 3)); g.instanceCount = n;
  return new THREE.Mesh(g, new THREE.ShaderMaterial({ name: nom, side: THREE.BackSide,   /* une seule coque visible par côté, comme sur le site */
    uniforms: { ...U, uDessin: { value: texture(img.toile, true) } }, vertexShader: VS_POISSON(R), fragmentShader: FRAG_ORG({ dessin: true, decoupe: true, r: reglage(nom) }) }));
}
/* POSÉS SUR LE FOND — suivent la pente ; la gorgone pousse vers le haut ; anémone et gorgone bougent avec le courant */
function poses(img, nom, liste) {
  const F = FORMES[nom], f = F === 'oursin' ? v3dIlluOursin(THREE, img, true) : F === 'anemone' ? v3dIlluAnemone(THREE, img) : F === 'boule' ? v3dIlluBoule(THREE, img) : v3dIlluEventail(THREE, img);
  if (!f.geo.attributes.normal) f.geo.computeVertexNormals();
  f.geo.computeBoundingBox(); const t = f.geo.boundingBox.getSize(new THREE.Vector3()), etendue = Math.max(t.x, t.y, t.z) || 1;
  const o = { dessin: !f.modele, decoupe: !f.modele && !f.miroir, bosses: !!f.bosses, r: reglage(nom) }, un = { ...U }, coul = !!f.geo.attributes.color, souple = !!f.geo.attributes.aSouple && nom !== 'oursin';
  if (o.dessin) { un.uDessin = { value: texture(f.toile || img.toile, true) }; if (f.miroir) un.uDessin.value.wrapS = un.uDessin.value.wrapT = THREE.MirroredRepeatWrapping; }
  if (o.bosses) un.uBosses = { value: texture(f.bosses, false) };
  const m = new THREE.InstancedMesh(f.geo, new THREE.ShaderMaterial({ name: nom, side: THREE.DoubleSide, uniforms: un, vertexColors: coul,
    vertexShader: `uniform float uTemps; varying vec3 vP, vN, vC; varying vec2 vU; ${souple ? 'attribute float aSouple;' : ''}
void main() { vec3 p = position; vU = ${o.dessin ? 'uv' : 'vec2(0.0)'};
  ${souple ? `float oP = instanceMatrix[3][0] * 1.3 + instanceMatrix[3][1] * 1.7;
  p.xy += aSouple * (vec2(sin(uTemps * 0.62 + oP), cos(uTemps * 0.47 + oP * 1.4)) * 0.045 + vec2(sin(uTemps * 1.25 + position.x * 7.0 + oP), cos(uTemps * 1.05 + position.y * 7.0)) * 0.022);` : ''}
  vP = (instanceMatrix * vec4(p, 1.0)).xyz; vN = mat3(instanceMatrix) * normal; vC = instanceColor ${coul ? '* color.rgb' : ''};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0); }`, fragmentShader: FRAG_ORG(o) }), liste.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), qz = new THREE.Quaternion(), haut = new THREE.Vector3(0, 0, 1), n = new THREE.Vector3(), c = new THREE.Color();
  liste.forEach((p, i) => {
    const S = p.taille / 100 * (GROSSI_AR[p.id] || GROSSI_AR._autre) / etendue; n.fromArray(p.n); if (n.z < 0.2) n.copy(haut);
    let z = p.sol - f.H * S * 0.06; qz.setFromAxisAngle(haut, p.cap);
    if (F === 'boule') { q.copy(qz); z = p.sol - f.H * S * 0.08; } else { if (F === 'eventail') { n.lerp(haut, 0.7).normalize(); z = p.sol - 0.01; } q.setFromUnitVectors(haut, n).multiply(qz); }
    m.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, p.y, z), q, new THREE.Vector3(S, S, S))); m.setColorAt(i, c.setRGB(...p.teinte));
    p.posImm.set(p.x, p.y, z + f.H * S * 0.5);
  });
  return m;
}
/* POSIDONIE — feuilles, houle et couleurs de 33-3d-posidonie.js. Tous les pieds, un seul niveau de détail (il y en a peu ici).
   LOUPE : le téléphone est à 60-150 m de l'île (à son échelle) ; les feuilles sont dessinées comme si on était 12 fois plus près. */
function herbier(pieds) {
  const n = pieds.length, g = v3dPosiPied(THREE, [0, .3, .6, .86, 1], 7, true), A = new Float32Array(n * 3), B = new Float32Array(n * 3); let gr = 7; const al = () => (gr = (gr * 16807) % 2147483647) / 2147483647;
  pieds.forEach((p, i) => { A.set([p[0], p[1], p[2] - 0.015], i * 3); B.set([al() * 6.2832, 0.775 + 0.525 * al(), al()], i * 3); });
  g.setAttribute('aPied', new THREE.InstancedBufferAttribute(A, 3)); g.setAttribute('aAlea', new THREE.InstancedBufferAttribute(B, 3)); g.instanceCount = n;
  return new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'posidonie', side: THREE.DoubleSide, uniforms: { ...U },
    vertexShader: `uniform float uTemps; uniform vec3 uOeil; attribute vec4 aFeuille; attribute vec3 aPied, aAlea; varying vec3 vN, vP; varying vec2 vU; varying float vHaut; flat varying vec4 vK;
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
vec2 houle(vec2 p, float s) { float r = 0.62 + 0.38 * sin(uTemps * 0.23 + p.x * 0.16 - p.y * 0.19);
  float a = sin(uTemps * 1.05 - dot(p, vec2(0.42, 0.2)) - s * 1.1), b = sin(uTemps * 0.63 - dot(p, vec2(-0.19, 0.5)) - s * 0.8 + 1.3);
  return vec2(0.92, 0.39) * (a * 0.42 * r + 0.07) + vec2(-0.39, 0.92) * b * 0.17; }
void main() {
  float s = position.y, d = distance(uOeil, aPied) / 12.0, g = h1(aAlea.z * 31.0 + aFeuille.y * 3.7 + aFeuille.x * 9.0), az = aAlea.x + aFeuille.y + (g - 0.5) * 0.7;
  vec2 D = vec2(cos(az), sin(az)); bool gaine = aFeuille.w < 0.0;
  float L = 0.95 * aFeuille.z * aAlea.y * (0.82 + 0.36 * h1(g * 17.0)), larg = 0.014 * (1.6 + 0.10 * d) * position.x;
  vec2 th = D * aFeuille.x * (0.6 + 0.8 * g) * 0.75 + (gaine ? vec2(0.0) : houle(aPied.xy, s) * (0.7 + 0.55 * g + 0.35 * aFeuille.w));
  float m = length(th) + 1e-4, a = m * s; vec2 q = th / m; vec3 p = vec3(q * (1.0 - cos(a)), sin(a)) * L / m; p.xy += D * (aFeuille.x * 0.42 * s * L + 0.006);
  vec3 t = normalize(vec3(q * sin(a) + D * aFeuille.x * 0.42, cos(a))); float tw = (g - 0.5) * 1.5 * (0.3 + s);
  vec3 b = vec3(-D.y, D.x, 0.0) * cos(tw) + vec3(D, 0.0) * sin(tw); b = normalize(b - t * dot(b, t));
  vN = normalize(cross(t, b) + b * position.z * 0.45); vP = aPied + p + b * larg; vU = vec2(position.z, s); vK = vec4(aFeuille.w, g, L, d); vHaut = clamp(p.z / 0.5, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: COMMUN + `varying vec3 vN, vP; varying vec2 vU; varying float vHaut; flat varying vec4 vK;
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float age = vK.x, g = vK.y, loin = smoothstep(6.0, 16.0, vK.w); vec3 c, N = normalize(vN), V = normalize(uOeil - vP); if (dot(N, V) < 0.0) N = -N;
  if (age < 0.0) c = mix(vec3(0.17, 0.11, 0.06), vec3(0.40, 0.27, 0.15), vU.y);
  else {
    c = mix(mix(vec3(0.54, 0.70, 0.27), vec3(0.30, 0.52, 0.20), smoothstep(0.0, 0.5, age)), vec3(0.18, 0.39, 0.20), smoothstep(0.45, 1.0, age)) * (0.84 + 0.4 * h1(g * 53.0));
    float bt = 0.80 + 0.17 * h1(g * 7.1), br = step(0.42, age) * smoothstep(bt, bt + 0.09, vU.y); c = mix(c, mix(vec3(0.45, 0.33, 0.18), vec3(0.25, 0.17, 0.10), h1(g * 91.0)), br * 0.92); }
  float di = max(0.0, dot(N, SOLEIL)), tr = max(0.0, dot(-N, SOLEIL)), vif = step(0.0, age);
  c *= (0.55 + 0.62 * di + 0.5 * tr) * mix(0.16 + 0.14 * loin, 1.15 + 0.12 * loin, smoothstep(0.0, 0.9 - 0.25 * loin, vHaut));
  c += vec3(0.10, 0.15, 0.02) * tr * vHaut * vif + vec3(0.25, 0.33, 0.30) * pow(max(0.0, dot(N, normalize(SOLEIL + V))), 26.0) * 0.45 * vHaut * vif;
  gl_FragColor = vec4(c * mix(vec3(1.0), vec3(0.74, 0.96, 1.0), min(1.0, vK.w * 0.035)) * 0.76 * vec3(0.84, 0.90, 0.92), 1.0); ${SCAN} }` }));
}

/* ---------- LECTURE DES DONNÉES ---------- */
/* Une ligne de organismes_zone3.json -> un objet (l'ordre des valeurs est écrit dans « note », en tête du fichier) */
export function lirePoint(p, especes) {
  const id = p[3], nom = (especes[id] || {}).illustration, o = { id, x: p[0], y: p[1], sol: p[2], temp: p[4], prof: p[5], taille: p[6], haut: p[7], pente: p[8], surface: p[9] };
  o.posImm = new THREE.Vector3(p[0], p[1], p[2] + 0.5); o.posDet = new THREE.Vector3(p[0], p[1], p[2] + o.haut + 0.3);
  if (o.surface != null) return o;
  o.teinte = p.slice(10, 13); o.cap = p[13];
  if (FORMES[nom] === 'poisson') {
    o.nage = POISSONS[nom]; [o.g1, o.g2, o.g3, o.sens] = p.slice(14, 18); o.S = o.taille / 100 * GROSSI_AR.poisson;
    o.bx = p[0] + p[20]; o.by = p[1] + p[21]; o.bz = p[18] + p[22]; o.r = o.nage.boucle * (0.7 + 0.6 * o.g2) * o.S * p[19];
  } else o.n = p.slice(14, 17);
  return o;
}
export function peupler(groupe, points, especes, pieds) {
  const par = {}; points.forEach(o => { if (o.surface == null) (par[o.id] = par[o.id] || []).push(o); });
  Object.entries(par).forEach(([id, liste]) => {
    const nom = especes[id].illustration;
    if (!FORMES[nom]) { console.error('Espèce sans forme 3D : ' + id); return; }
    v3dIlluImage(nom).then(img => { const m = FORMES[nom] === 'poisson' ? bancDePoissons(img, nom, liste) : poses(img, nom, liste); m.frustumCulled = false; groupe.add(m); })
      .catch(e => console.error('Dessin introuvable : ' + nom, e));
  });
  if (pieds && pieds.length) { const h = herbier(pieds); h.frustumCulled = false; groupe.add(h); }
}
