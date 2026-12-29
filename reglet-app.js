setTimeout(function(){
  "use strict";

  /* ============================================================
     Prototype COULISSE, storyboard 01 à 13.
     01 à 4 : intro automatique. 5 à 13 : scrub scroll réversible,
     300 px par transition (2 à 3 coups de molette).
     Unités scène : millimètres. Ouverture large 54 mm, fermeture
     sur la lettre à 37,3 mm. Plan 13 : page sombre, loupe vernier.
     ============================================================ */
  var PX_PER_PLAN = 300;
  var PLAN_FIRST = 4, PLAN_LAST = 25;
  var OPEN_FINAL = 37.3;
  var OPEN_WIDE = 68;          // ouverture large avant mesure, puis fermeture sur la lettre
  var GAP = { x: 120, y: 30 };          // centre de l'ouverture des mors, plans 7 à 11
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var fallbackEl = document.getElementById("fallback");
  function showFallback(msg){
    if (msg) fallbackEl.textContent = msg;
    fallbackEl.style.display = "grid";
    stage.setAttribute("aria-busy", "false");
  }
  var stage = document.getElementById("stage");
  var canvas = document.getElementById("gl");
  var focusEl = document.getElementById("focusCircle");
  var blackFillEl = document.getElementById("blackFill");
  var measureEl = document.getElementById("measureText");
  var redArrowEl = document.getElementById("redArrow");
  var cmLineEl = document.getElementById("cmLine"), cmNumEl = document.getElementById("cmNum"), wordEl = document.getElementById("wordReglet");
  var m3El = document.getElementById("m3"), m0El = document.getElementById("m0"), mmmEl = document.getElementById("mmm");
  var chevron = document.getElementById("chevron");
  var bar = document.getElementById("bar");

  if (typeof THREE === "undefined") {
    showFallback("Le moteur 3D n'a pas pu se charger.");
    return;
  }
  function makeRenderer(cv, alpha){
    var tries = [
      { canvas: cv, antialias: true, alpha: !!alpha, powerPreference: "high-performance" },
      { canvas: cv, antialias: false, alpha: !!alpha },
      { canvas: cv }
    ];
    var lastErr = null;
    for (var i = 0; i < tries.length; i++) {
      try { return new THREE.WebGLRenderer(tries[i]); }
      catch (e) { lastErr = e; }
    }
    throw lastErr;
  }
  var renderer, rendererFocus, scene, camera, cameraFocus;
  try {
    renderer = makeRenderer(canvas, false);
  } catch (e) {
    showFallback("WebGL indisponible sur cet appareil.");
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoft ignore shadow.radius en r128
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.localClippingEnabled = true;

  /* Rendus secondaires créés à la demande, pas au chargement :
     texte net du plan 13, et loupe vernier. */
  var rendererText = null;
  function ensureTextRenderer(){
    if (rendererText) return rendererText;
    rendererText = makeRenderer(document.getElementById("glText"), true);
    rendererText.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    rendererText.setClearColor(0x000000, 0);
    rendererText.outputEncoding = THREE.sRGBEncoding;
    rendererText.localClippingEnabled = true;
    if (rendererText) rendererText.setSize(W, H, false);
    return rendererText;
  }
  function ensureFocusRenderer(){
    if (rendererFocus) return rendererFocus;
    rendererFocus = makeRenderer(document.getElementById("glFocus"), false);
    rendererFocus.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    var fs = focusEl.clientWidth || 440;
    rendererFocus.setSize(fs, fs, false);
    rendererFocus.outputEncoding = THREE.sRGBEncoding;
    rendererFocus.toneMapping = THREE.ACESFilmicToneMapping;
    rendererFocus.toneMappingExposure = 1.02;
    var pmremFocus = new THREE.PMREMGenerator(rendererFocus);
    envTexFocus = pmremFocus.fromScene(envScene, 0.035).texture;
    pmremFocus.dispose();
    return rendererFocus;
  }

  scene = new THREE.Scene();
  var BG_WARM = new THREE.Color(0xece9e2);
  var BG_DARK = new THREE.Color(0x141412);
  scene.background = BG_WARM.clone();

  camera = new THREE.PerspectiveCamera(32, 1, 1, 1600);
  cameraFocus = new THREE.PerspectiveCamera(32, 1, 5, 400);

  var envTexMain = null, envTexFocus = null, envScene = null;
  /* Environnement studio pour l'acier brossé (un par contexte WebGL) */
  (function buildEnvironment(){
    var env = new THREE.Scene();
    env.background = new THREE.Color(0x9aa0a4);
    function panel(w, h, x, y, z, rx, ry, intensity, color){
      var m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: color })
      );
      m.material.color.multiplyScalar(intensity);
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
      env.add(m);
    }
    panel(30, 12, 0, 14, 0, Math.PI / 2, 0, 4.0, 0xffffff);      // plafond lumineux
    panel(26, 8, -16, 4, 6, 0, Math.PI / 2.6, 2.6, 0xf2f4f6);    // gauche
    panel(26, 8, 16, 2, 4, 0, -Math.PI / 2.6, 1.7, 0xe8ecef);    // droite
    panel(34, 10, 0, 3, 18, 0, Math.PI, 1.15, 0xffffff);         // face caméra
    panel(34, 12, 0, -12, 0, -Math.PI / 2, 0, 0.55, 0x8b9094);   // sol
    envScene = env;
    var pmrem = new THREE.PMREMGenerator(renderer);
    envTexMain = pmrem.fromScene(env, 0.035).texture;
    pmrem.dispose();
    scene.environment = envTexMain;
  })();

  var key = new THREE.DirectionalLight(0xffffff, 0.85);
  key.position.set(35, 85, 240);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -210; key.shadow.camera.right = 210;
  key.shadow.camera.top = 170; key.shadow.camera.bottom = -170;
  key.shadow.camera.near = 40; key.shadow.camera.far = 620;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 7;
  key.shadow.normalBias = 0.03;
  scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f8a7d, 0.35));

  /* Fond recevant l'ombre portée */
  var backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(1100, 700),
    new THREE.ShadowMaterial({ opacity: 0.10 })
  );
  backdrop.position.z = -46;
  backdrop.receiveShadow = true;
  scene.add(backdrop);


  /* ---------------- Réglet (GLB de l'utilisateur) ---------------- */
  var rulerGroup = new THREE.Group();      // position / rotation chorégraphiées
  var rulerInner = new THREE.Group();      // conversion d'axes GLB -> scène
  rulerGroup.add(rulerInner);
  scene.add(rulerGroup);
  /* GLB : X longueur, Y épaisseur (-2..1), Z largeur (-25..0), mm.
     Scène : X longueur, Y largeur, Z épaisseur, face avant vers caméra. */
  rulerInner.matrixAutoUpdate = false;
  rulerInner.matrix.makeBasis(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, -1, 0)
  );
  rulerInner.matrix.setPosition(-67.5, -12.5, 0.5);

  var coulisseau = null, partBati = null, partSup = null;   // pièces du modèle, animées séparément dans la vue éclatée
  var rulerReady = false;
  (function(){
    (window.REGLET_GLB_B64 ? Promise.resolve(Uint8Array.from(atob(window.REGLET_GLB_B64), function(c){return c.charCodeAt(0);}).buffer)
      : fetch("reglet-assets/reglet.glb").then(function(r){
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.arrayBuffer();
        })).then(function(buffer){
    new THREE.GLTFLoader().parse(buffer, "", function(gltf){
    gltf.scene.traverse(function(obj){
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = false;
        var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function(m){
          m.envMapIntensity = 0.78;
          if (m.color) m.color.multiplyScalar(0.62);   // acier plus gris, moins brûlé
          if (m.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        });
      }
      if (obj.name === "COULISSEAU_Mobile") coulisseau = obj;
      if (obj.name === "CORPS_Plaque_bati") partBati = obj;
      if (obj.name === "CORPS_Plaque_superieure") partSup = obj;
    });
    rulerInner.add(gltf.scene); if (coulisseau) coulisseauParent = coulisseau.parent;
    rulerReady = true;
    needsRender = true;
    maybeStart();
    }, function(err){
      console.error("Chargement du modèle réglet échoué", err);
      showFallback("Le modèle 3D du réglet n'a pas pu se charger.");
    });
    }).catch(function(err){
      console.error("Chargement du modèle réglet échoué", err);
      showFallback("Le modèle 3D du réglet n'a pas pu se charger.");
    });
  })();

  /* ---------------- Logo COULISSE, SVG utilisateur plat basculé ---------------- */
  var logoPivot = new THREE.Group();       // bascule du plan du logo, haut vers nous
  logoPivot.position.set(0, 0, -30);
  scene.add(logoPivot);
  var logoGroup = new THREE.Group();
  var logoLetters = [];
  var LOGO_SCALE = 172 / 2000;
  logoGroup.scale.set(LOGO_SCALE, -LOGO_SCALE, LOGO_SCALE);
  logoGroup.position.set(-86, 21.5, 0);
  logoPivot.add(logoGroup);
  logoGroup.traverse(function(o){ o.frustumCulled = false; });
  var logoReady = false;

  function parsePath(d){
    var tokens = d.match(/[MLCHVZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) || [];
    var subpaths = [], cur = null, i = 0, cmd = "", x = 0, y = 0;
    function num(){ return parseFloat(tokens[i++]); }
    while (i < tokens.length) {
      if (/[MLCHVZ]/i.test(tokens[i])) cmd = tokens[i++].toUpperCase();
      if (cmd === "M") {
        x = num(); y = num();
        cur = new THREE.Path(); cur.moveTo(x, y); subpaths.push(cur);
        cmd = "L";
      } else if (cmd === "L") {
        x = num(); y = num(); cur.lineTo(x, y);
      } else if (cmd === "H") {
        x = num(); cur.lineTo(x, y);
      } else if (cmd === "V") {
        y = num(); cur.lineTo(x, y);
      } else if (cmd === "C") {
        var x1 = num(), y1 = num(), x2 = num(), y2 = num();
        x = num(); y = num();
        cur.bezierCurveTo(x1, y1, x2, y2, x, y);
      } else if (cmd === "Z") {
        if (cur) cur.closePath();
      } else { i++; }
    }
    return subpaths;
  }

  fetch("reglet-assets/logo.svg").then(function(r){
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.text();
  }).then(function(svgText){
    var doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    var groups = doc.querySelectorAll("g[id]");
    /* Noir franc : 0x000000 survit à la conversion sRGB du renderer,
       un quasi-noir ressortait gris-brun délavé. */
    var ink = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0, side: THREE.DoubleSide,
      toneMapped: false
    });
    groups.forEach(function(g){
      var shape = null;
      var pathEl = g.querySelector("path");
      var rectEl = g.querySelector("rect");
      if (pathEl) {
        var subs = parsePath(pathEl.getAttribute("d"));
        if (!subs.length) return;
        shape = new THREE.Shape(subs[0].getPoints(24));
        for (var k = 1; k < subs.length; k++) {
          shape.holes.push(new THREE.Path(subs[k].getPoints(24)));
        }
      } else if (rectEl) {
        var rx = parseFloat(rectEl.getAttribute("x")), ry = parseFloat(rectEl.getAttribute("y"));
        var rw = parseFloat(rectEl.getAttribute("width")), rh = parseFloat(rectEl.getAttribute("height"));
        shape = new THREE.Shape();
        shape.moveTo(rx, ry); shape.lineTo(rx + rw, ry);
        shape.lineTo(rx + rw, ry + rh); shape.lineTo(rx, ry + rh);
        shape.closePath();
      }
      if (!shape) return;
      var geo = new THREE.ShapeGeometry(shape, 24);   // SVG plat, aucun volume ajouté
      var mesh = new THREE.Mesh(geo, ink.clone());
      mesh.castShadow = false;
      var tr = g.getAttribute("transform") || "";
      var mm = tr.match(/matrix\(([^)]+)\)/);
      if (mm) {
        var v = mm[1].split(/[,\s]+/).map(parseFloat);
        var m4 = new THREE.Matrix4().set(
          v[0], v[2], 0, v[4],
          v[1], v[3], 0, v[5],
          0, 0, 1, 0,
          0, 0, 0, 1
        );
        mesh.applyMatrix4(m4);
      }
      geo.computeBoundingBox();
      var bb = geo.boundingBox;
      mesh.userData.centerX = (bb.min.x + bb.max.x) / 2;
      mesh.frustumCulled = false;
      geo.computeBoundingSphere();
      logoGroup.add(mesh);
      logoLetters.push(mesh);
    });
    logoLetters.sort(function(a, b){ return a.userData.centerX - b.userData.centerX; });
    logoReady = true;
    needsRender = true;
    maybeStart();
  }).catch(function(err){ console.error("Chargement du logo échoué", err); logoReady = true; maybeStart(); });

  /* ---------------- Texte placeholder « Text », lettre par lettre ---------------- */
  var textGroup = new THREE.Group();       // origine : centre de la dernière lettre
  textGroup.position.z = -7;
  scene.add(textGroup);
  var texGroup = new THREE.Group(); texGroup.position.z = -7; scene.add(texGroup);
  var arrowMat = new THREE.MeshBasicMaterial({ color:0x16150f, toneMapped:false });
  var arrowTex = new THREE.TextureLoader().load("reglet-assets/fleche-droite.svg");
  arrowTex.encoding = THREE.sRGBEncoding;
  function makeBigArrow(dir){
    var a = new THREE.Mesh(
      new THREE.PlaneGeometry(84, 84),
      new THREE.MeshBasicMaterial({ map:arrowTex, transparent:true, alphaTest:0.1, toneMapped:false })
    );
    a.scale.x = dir;
    a.position.set(dir*170, 24, 15); scene.add(a);
    return a;
  }
  var arrowLeft = makeBigArrow(1);
  var arrowRight = makeBigArrow(-1);
  /* Vernier rouge, visible seulement pendant le focus noir */
  var vernierRed = (function(){
    var c = document.createElement("canvas"); c.width = 1024; c.height = 512;
    var x = c.getContext("2d");
    x.strokeStyle = "#d81f26"; x.fillStyle = "#d81f26"; x.lineWidth = 16;
    x.font = "900 150px Archivo, sans-serif"; x.textAlign = "center";
    for (var i = 0; i <= 10; i++) {
      var px = 112 + i * 80;
      var len = (i % 5 === 0) ? 230 : 150;
      x.beginPath(); x.moveTo(px, 20); x.lineTo(px, 20 + len); x.stroke();
      if (i % 5 === 0) x.fillText(String(i), px, 430);
    }
    var tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    var m = new THREE.Mesh(new THREE.PlaneGeometry(11, 5.5),
      new THREE.MeshBasicMaterial({ map:tex, transparent:true, opacity:0, depthWrite:false, toneMapped:false }));
    m.position.set(-60.3, -7.5, 4); m.renderOrder = 3;
    rulerGroup.add(m);
    return m;
  })();
  var letters = [];                        // {mesh, isLast}
  /* Masque d'émergence : rien du texte à droite du bord du réglet vertical */
  var clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6);
  var textReady = false;
  var T_HEIGHT = OPEN_FINAL;               // le « t » mesuré fait 37,3 mm de haut

  function buildText(){
    var word = "Caliper";
    var S = 720;                           // taille de fonte du canevas, px
    var meas = document.createElement("canvas").getContext("2d");
    meas.font = "900 " + S + "px Archivo, sans-serif";
    var metrics = [];
    var pen = 0;
    for (var i = 0; i < word.length; i++) {
      var m = meas.measureText(word[i]);
      metrics.push({
        ch: word[i], advance: m.width, penX: pen,
        left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight,
        ascent: m.actualBoundingBoxAscent, descent: m.actualBoundingBoxDescent
      });
      pen += m.width;
    }
    var tMet = metrics[metrics.length - 1];
    var mmPerPx = T_HEIGHT / meas.measureText("t").actualBoundingBoxAscent;  // hauteur du t = ouverture des mors
    var tCenterPx = tMet.penX + (tMet.right - tMet.left) / 2;
    metrics.forEach(function(mt, idx){
      var pad = 14;
      var wPx = mt.left + mt.right + pad * 2;
      var hPx = mt.ascent + mt.descent + pad * 2;
      var c = document.createElement("canvas");
      c.width = Math.ceil(wPx); c.height = Math.ceil(hPx);
      var ctx = c.getContext("2d");
      ctx.font = "900 " + S + "px Archivo, sans-serif";
      ctx.fillStyle = "#16150f";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(mt.ch, pad + mt.left, pad + mt.ascent);
      var tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      var mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
        clippingPlanes: [clipPlane]
      });
      var mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(wPx * mmPerPx, hPx * mmPerPx), mat
      );
      var centerPx = mt.penX + (mt.right - mt.left) / 2;
      mesh.userData.relX = (centerPx - tCenterPx) * mmPerPx;
      mesh.userData.relY = ((mt.ascent - mt.descent) / 2) * mmPerPx - T_HEIGHT / 2;
      mesh.renderOrder = 2;
      (idx === metrics.length - 1 ? textGroup : texGroup).add(mesh);
      letters.push({ mesh: mesh, isLast: idx === metrics.length - 1 });
    });
    textReady = true;
    needsRender = true;
    maybeStart();
  }
  if (document.fonts && document.fonts.load) {
    Promise.race([
      document.fonts.load('900 100px Archivo'),
      new Promise(function(res){ setTimeout(res, 1800); })
    ]).then(buildText);
  } else { buildText(); }

  /* ---------------- États des plans 4 à 13 ----------------
     rx,ry,rz : réglet. open : ouverture coulisseau (mm).
     tX,tY : centre du « t ». texShift/texO : lettres T,e,x.
     camX,camY,camD : caméra. dark : 0 fond chaud, 1 page noir et gris.
     logoTilt : bascule du logo, haut vers le spectateur, en degrés. */
  var STATES = [
    /* 4  fin d'intro, logo noir entier juste au-dessus du réglet,
          basculé haut vers nous, attente scroll */
    { rx:0,     ry:-4,  rz:0,   tiltY:0, tiltX:-24, open:0,
      logoY:27,  logoO:1, logoTilt:44, tX:262, tY:GAP.y, texShift:0,    texO:1, textO:0, textRot:0,
      camX:0,   camY:0,   camD:322, dark:0, circle:0, chev:1 },
    /* 5  logo vers le haut en basculant plus, réglet pivote vers la droite */
    { rx:58,    ry:14,  rz:-36, tiltY:-6,  tiltX:2, open:18,
      logoY:128, logoO:0, logoTilt:44, tX:262, tY:GAP.y, texShift:0,    texO:1, textO:0, textRot:0,
      camX:25,  camY:0,   camD:372, dark:0, circle:0, chev:0 },
    /* 6  rotation vers la verticale, coulisseau s'ouvre largement, texte encore invisible */
    { rx:100,   ry:-30, rz:-72, tiltY:-3,  tiltX:1, open:42,
      logoY:128, logoO:0, logoTilt:44, tX:262, tY:GAP.y, texShift:0,    texO:1, textO:0, textRot:0,
      camX:40,  camY:-8,  camD:398, dark:0, circle:0, chev:0 },
    /* 7  vertical à droite, coulisseau sorti et ouvert large, texte encore
          strictement invisible : il n'apparaît qu'après ce moment */
    { rx:183,   ry:GAP.y - 86.15, rz:-90, tiltY:-4, tiltX:0, open:OPEN_WIDE,
      logoY:128, logoO:0, logoTilt:44, tX:420, tY:GAP.y + 6, texShift:0,    texO:1, textO:0, textRot:0,
      camX:38,  camY:-12, camD:405, dark:0, circle:0, chev:0 },
    /* 8  le mot entier émerge d'entre les mors en grandissant, dernière
          lettre solidaire du mot, jamais laissée derrière le réglet */
    { rx:183,   ry:GAP.y - 86.15, rz:-90, tiltY:-4, tiltX:0, open:OPEN_WIDE,
      logoY:128, logoO:0, logoTilt:44, tX:166, tY:GAP.y + 6, texShift:0,    texO:1, textO:1, textRot:0,
      camX:34,  camY:-10, camD:402, dark:0, circle:0, chev:0 },
    /* 9  le mot entier, dernière lettre comprise, glisse vers le centre.
          L'arrêt de la dernière lettre ne vient qu'ensuite, plan 10. */
    { rx:183,   ry:GAP.y - 86.15, rz:-90, tiltY:-4, tiltX:0, open:OPEN_WIDE,
      logoY:128, logoO:0, logoTilt:44, tX:109,  tY:GAP.y + 6, texShift:0,    texO:1, textO:1, textRot:0,
      camX:32,  camY:-10, camD:402, dark:0, circle:0, chev:0 },
    /* 10 rotation terminée au centre, réglet encore ouvert */
    { rx:30, ry:GAP.y, rz:0, tiltY:0, tiltX:0, open:OPEN_WIDE,
      logoY:128, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:1, textRot:270,
      camX:0,   camY:5,   camD:435, dark:0, circle:0, chev:0 },
    /* 11 les deux grosses flèches se rapprochent, le coulisseau se referme sur la lettre */
    { rx:30, ry:GAP.y, rz:0, tiltY:0, tiltX:0, open:30,
      logoY:128, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:1, textRot:270,
      camX:0,   camY:5,   camD:435, dark:0, circle:0, chev:0 },
    /* 12 gros zoom vernier et graduations, page commence à s'assombrir */
    { rx:30, ry:GAP.y, rz:0, tiltY:0, tiltX:0, open:30,
      logoY:128, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:1, textRot:270,
      camX:-32, camY:23,  camD:122, dark:0, circle:1, chev:0 },
    /* 13 page noir et gris, loupe zoomée sur le vernier, t immobile,
          texte entier revenu de la gauche */
    { rx:30, ry:GAP.y, rz:0, tiltY:0, tiltX:0, open:30,
      logoY:128, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:1, textRot:270,
      camX:-32, camY:23,  camD:122, dark:0, circle:1, chev:0 },
    /* 14 zoom dans le centre du zéro, page entièrement noire */
    { rx:30, ry:GAP.y, rz:0, tiltY:0, tiltX:0, open:30,
      logoY:128, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:1, textRot:270,
      camX:-32, camY:23,  camD:122, dark:1, circle:1, chev:0 },
    /* 15 le pied à coulisse réarrive d'en haut, comme l'intro */
    { rx:0, ry:-4, rz:0, tiltY:0, tiltX:-24, open:0,
      logoY:27, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:0, textRot:270,
      camX:0, camY:5, camD:320, dark:1, circle:0, chev:0 }
,
    /* 16 monte en haut à droite, zéro au centre, point blanc dessous */
    { rx:75.3, ry:20, rz:0, tiltY:0, tiltX:0, open:0,
      logoY:27, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:0, textRot:270,
      camX:0, camY:5, camD:240, dark:1, circle:0, chev:0 },
    /* 17 glisse vers la gauche, la ligne grandit, le chiffre monte */
    { rx:-74.7, ry:20, rz:0, tiltY:0, tiltX:0, open:0,
      logoY:27, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:0, textRot:270,
      camX:0, camY:5, camD:240, dark:1, circle:0, chev:0 }
,
    /* 18 le réglet part vers la gauche, le mot Réglet derrière */
    { rx:-260, ry:20, rz:0, tiltY:0, tiltX:0, open:0,
      logoY:27, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:0, textRot:270,
      camX:0, camY:5, camD:240, dark:1, circle:0, chev:0 }
,
    /* 19 zoom sur le mot, page blanche */
    { rx:-260, ry:20, rz:0, tiltY:0, tiltX:0, open:0,
      logoY:27, logoO:0, logoTilt:44, tX:-47, tY:GAP.y - 12, texShift:-240, texO:0, textO:0, textRot:270,
      camX:0, camY:5, camD:240, dark:1, circle:0, chev:0 }
  ];

  /* ---------------- Chapitre final, plans 20 à 24 ----------------
     Après la page blanche : le réglet revient, tourne sur lui-même, s'éclate en
     ses trois pièces (bâti, coulisseau, plaque supérieure), puis le coulisseau
     parcourt sa course avec un compteur en millimètres. expl : 0 = assemblé, 1 = éclaté. */
  (function(){
    var base = STATES[STATES.length - 1];
    function mk(o){ var n = {}; for (var k in base) n[k] = base[k]; for (var k2 in o) n[k2] = o[k2]; return n; }
    /* 20 retour sur fond clair, le réglet glisse depuis la gauche, vu en perspective */
    STATES.push(mk({ rx:0,  ry:0,  rz:0,   tiltY:-40, tiltX:12, open:0,   camX:0, camY:0,  camD:300, dark:0, expl:0 }));
    /* 21 tour complet sur l'axe vertical, le coulisseau s'entrouvre */
    STATES.push(mk({ rx:0,  ry:0,  rz:0,   tiltY:320, tiltX:12, open:45,  camX:0, camY:0,  camD:290, dark:0, expl:0 }));
    /* 22 vue éclatée : trois plaques décollées, vue en plongée */
    STATES.push(mk({ rx:0,  ry:-2, rz:-10, tiltY:335, tiltX:34, open:60,  camX:-18, camY:-14, camD:290, dark:0, expl:1 }));
    /* 23 remontage, puis course complète du coulisseau */
    STATES.push(mk({ rx:0,  ry:0,  rz:0,   tiltY:360, tiltX:0,  open:100, camX:-38, camY:0,  camD:330, dark:0, expl:0 }));
    /* 24 le coulisseau se referme, fin du chapitre final */
    STATES.push(mk({ rx:0,  ry:0, rz:0,   tiltY:360, tiltX:0,  open:0,   camX:0, camY:0,  camD:330, dark:0, expl:0 }));
    /* 25 fin comme la page d'accueil : réglet fermé centré, logo COULISSE
       3D noir basculé haut vers nous au-dessus, bouton Voir la boutique */
    STATES.push(mk({ rx:0,  ry:-4, rz:0,   tiltY:360, tiltX:-24, open:0,  camX:0, camY:0,  camD:322, dark:0, expl:0, logoY:27, logoO:1, logoTilt:44 }));
    STATES.forEach(function(st){ if (st.expl === undefined) st.expl = 0; });
  })();
  var CAPTIONS = [
    { a:19.9, b:20.9,  t:"Acier brossé, 155 mm de long." },
    { a:21.0, b:21.8,  t:"Gravure fine, glissement doux." },
    { a:21.8, b:22.55, t:"Trois pièces : le bâti, le coulisseau et la plaque supérieure." }
  ];
  var capEl = document.getElementById("stepCap"), sweepEl = document.getElementById("sweepNum"),
      sweepVal = document.getElementById("sweepVal"), outroEl = document.getElementById("outro");

  function clamp(v, a, b){ return v < a ? a : v > b ? b : v; }
  function smooth(t){ return t * t * (3 - 2 * t); }
  function lerp(a, b, t){ return a + (b - a) * t; }

  var stateScratch = {};
  function stateAt(plan){
    var p = clamp(plan, PLAN_FIRST, PLAN_LAST) - PLAN_FIRST;
    var i = Math.min(Math.floor(p), STATES.length - 2);
    var raw = clamp(p - i, 0, 1);
    if (i === 6) raw = raw < 0.5 ? 0 : clamp((raw - 0.5) / 0.5, 0, 1);
    if (i === 10) raw = clamp(raw * 1.2, 0, 1);
    var f = (i === 12) ? raw : raw + (smooth(raw) - raw) * 0.25; // glissement linéaire 16 vers 17
    var A = STATES[i], B = STATES[i + 1];
    for (var k in A) stateScratch[k] = lerp(A[k], B[k], f);
    return stateScratch;
  }

  /* ---------------- Intro automatique 01 à 4 ---------------- */
  var started = false, introT = reduced ? 1 : 0, introStart = 0;
  var startDeadline = performance.now() + 3500;
  function maybeStart(){
    if (started) return;
    if ((rulerReady && logoReady && textReady) || performance.now() > startDeadline) {
      started = true;
      introStart = performance.now();
      stage.setAttribute("aria-busy", "false");
      needsRender = true;
      canvas.classList.add("ready");
      applyDebugPlan();
      /* Refresh : revenir a l'endroit de l'animation ou on etait. */
      try {
        var savedPlan = parseFloat(localStorage.getItem("coulisse-plan") || "0");
        if (savedPlan > 4.05) {
          savedPlan = Math.min(savedPlan, PLAN_LAST);
          introT = 1; planCurrent = savedPlan;
          window.__restorePlan = savedPlan;
          window.__restoreUntil = performance.now() + 2500;
          window.scrollTo(0, planToY(savedPlan));
          lastScrollY = window.scrollY;
        }
      } catch (e) {}
    }
  }
  setTimeout(maybeStart, 3600);

  /* ---------------- Scroll scrub ---------------- */
  var SEG_PX = [300,300,300,300,300,300,300,360,360,360,360,300,360,360,360,360,360,360,360,360,360];
  /* Delais de scroll : 1200 px de pause juste apres le mot Caliper sorti
     (plan 8) et juste apres le 30 mm forme (plan 13.15, avant le zoom noir). */
  var PAUSES = [[8, 1200], [13.15, 1200], [18, 1200], [22, 600]];
  function targetPlan(){
    var y = window.scrollY, plan = PLAN_FIRST;
    for (var i = 0; i < SEG_PX.length; i++) {
      var segEnd = plan + 1, cursor = plan;
      for (var j = 0; j < PAUSES.length; j++) {
        var pp = PAUSES[j][0];
        if (pp > cursor && pp <= segEnd) {
          var chunk = SEG_PX[i] * (pp - cursor);
          if (y <= chunk) return cursor + y / SEG_PX[i];
          y -= chunk; cursor = pp;
          if (y <= PAUSES[j][1]) return pp;
          y -= PAUSES[j][1];
        }
      }
      var rest = SEG_PX[i] * (segEnd - cursor);
      if (y <= rest) return cursor + y / SEG_PX[i];
      y -= rest; plan = segEnd;
    }
    return PLAN_LAST;
  }
  var planCurrent = PLAN_FIRST; var planVel = 0; var gotoAnim = null;
  var lastScrollY = -1, lastScrollAt = 0;
  function planToY(plan){ var y = 0, p = plan - PLAN_FIRST; for (var i = 0; i < SEG_PX.length; i++){ if (p >= 1) { y += SEG_PX[i]; p -= 1; } else { y += SEG_PX[i] * Math.max(0, p); break; } } for (var j = 0; j < PAUSES.length; j++) if (PAUSES[j][0] < plan) y += PAUSES[j][1]; return y; }
  window.__planToY = planToY;
  window.__resetToShop = function(){
    introT = 1; needsRender = true;
  };
  window.addEventListener("wheel", function(){ gotoAnim = null; window.__restorePlan = null; }, { passive: true });
  /* Navigation clavier entre points cles */
  window.addEventListener("keydown", function(e){
    /* Pas de navigation d'animation en boutique, dans un champ de saisie, avec un modificateur,
       ni pour Espace/Entrée sur un bouton (qui doit rester cliquable au clavier). */
    if (window.__shopMode || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    var tg = e.target;
    if (tg && tg.closest) {
      if (tg.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.key === " " || e.key === "Enter") && tg.closest("button, a, summary")) return;
    }
    var dir = (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === " ") ? 1 :
              (e.key === "ArrowUp" || e.key === "ArrowLeft") ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    var plans = KEY_POINTS.map(function(k){ return k[0]; });
    var next = dir > 0 ? plans.find(function(pl){ return pl > planCurrent + 0.1; })
                       : plans.slice().reverse().find(function(pl){ return pl < planCurrent - 0.1; });
    if (next === undefined) return;
    introT = 1; needsRender = true; window.__restorePlan = null;
    gotoAnim = { from: planCurrent, to: next, start: performance.now(),
                 dur: Math.max(350, Math.abs(next - planCurrent) / 6 * 1000) };
  });
  window.addEventListener("beforeunload", function(){
    try { localStorage.setItem("coulisse-plan", String(targetPlan())); } catch (e) {}
  });
  window.addEventListener("touchstart", function(){ gotoAnim = null; }, { passive: true });
  var mouseX = 0, mouseY = 0, gazeX = 0, gazeY = 0, gazeF = 0;
  var shopF = 0;
  var manualOpen = null, dragStartX = 0, dragStartOpen = 0, dragging = false, manualClose = 0, manualCloseFrom = 0;
  var holdF = 0, openShift = 0, coulisseauParent = null, reStart = null, grabDX = 0, grabDY = 0, detached = false, held = false, detX = 0, detY = 0, detRot = 0, detZ = 6, physAcc = 0, bWorld = null, bBody = null, bGround = null, bMouseJoint = null, _ray = null, _pt = null, _plane = null, _ndc = null, _basisQ = null, _zAxis = null, _targetQ = null, _targetVec = null, reattach = 0;
  /* Physique Google Gravity : Box2DWeb, echelle 30 unites scene par metre,
     gravite 10, joint souris au point de prise. detX/detY = centre de
     gravite de la piece, a (50, 12.5) de son origine modele. */
  var PHYS_SCALE = 30, CG_X = 50, CG_Y = 12.5;
  window.addEventListener("pointerdown", function(e){
    if (introT < 1 || planCurrent > 4.05 || reattach > 0 || e.target.closest("button, .menu") || !coulisseau) return;
    var ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1), camera);
    var hits = ray.intersectObject(coulisseau, true);
    if (!hits.length) return;
    var cw = new THREE.Vector3(); coulisseau.getWorldPosition(cw);
    grabDX = hits[0].point.x - cw.x; grabDY = hits[0].point.y - cw.y;
    if (detached) { var gc = Math.cos(-detRot), gs = Math.sin(-detRot), gx = grabDX, gy = grabDY; grabDX = gx * gc - gy * gs; grabDY = gx * gs + gy * gc; }
    if (detached) { dragging = true; held = true; document.body.style.cursor = "grabbing"; return; }
    dragging = true; dragStartX = e.clientX;
    dragStartOpen = manualOpen === null ? 0 : manualOpen;
    document.body.style.cursor = "grabbing";
  });
  window.addEventListener("pointermove", function(e){
    if (!dragging) return;
    var pixelDelta = dragStartX - e.clientX;
    var raw = dragStartOpen + pixelDelta * 0.15;
    /* Ouverture jusqu'a 100, puis un court forcage en butee avant
       l'arrachement : le seuil se compte en pixels de drag, pas en mm. */
    var detachPx = (100 - dragStartOpen) / 0.15 + 75;
    if (!detached && pixelDelta > detachPx) { detached = true; held = true; detRot = 0; scene.attach(coulisseau); detZ = coulisseau.position.z; detX = coulisseau.position.x + CG_X; detY = coulisseau.position.y + CG_Y; metalHit(1400, 0.22, 0.4); }
    else if (!detached) manualOpen = clamp(raw, 0, 100);
    needsRender = true;
  }, { passive: true });
  window.addEventListener("pointerup", function(){ dragging = false; held = false; document.body.style.cursor = ""; });
  window.addEventListener("pointercancel", function(){ dragging = false; held = false; document.body.style.cursor = ""; });
  window.addEventListener("pointermove", function(e){
    mouseX = (e.clientX / window.innerWidth) * 2 - 1;
    mouseY = (e.clientY / window.innerHeight) * 2 - 1;
    needsRender = true;
  }, { passive: true });

  /* ---------------- Sons metalliques, synthese WebAudio, aucun fichier ---------------- */
  var audioCtx = null, slideGain = null, slideFilter = null, lastImpactAt = 0, prevVy = 0, prevOpenSnd = 0, lastTraceSndAt = 0;
  function ensureAudio(){
    if (!window.__soundOn) return null;
    if (!audioCtx) {
      try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var len = audioCtx.sampleRate * 2, buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        var ch = buf.getChannelData(0);
        for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        var src = audioCtx.createBufferSource(); src.buffer = buf; src.loop = true;
        slideFilter = audioCtx.createBiquadFilter(); slideFilter.type = "bandpass";
        slideFilter.frequency.value = 5200; slideFilter.Q.value = 2.2;
        slideGain = audioCtx.createGain(); slideGain.gain.value = 0;
        src.connect(slideFilter); slideFilter.connect(slideGain); slideGain.connect(audioCtx.destination);
        src.start();
      } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }
  function metalHit(freq, gain, dur){
    var ctx = ensureAudio(); if (!ctx) return;
    var t = ctx.currentTime;
    [freq, freq * 2.76, freq * 5.4].forEach(function(f, i){
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(gain / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (i + 1));
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur);
    });
    var nb = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate);
    var nd = nb.getChannelData(0);
    for (var i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
    var ns = ctx.createBufferSource(); ns.buffer = nb;
    var nf = ctx.createBiquadFilter(); nf.type = "highpass"; nf.frequency.value = 2500;
    var ng = ctx.createGain(); ng.gain.value = gain * 0.7;
    ns.connect(nf); nf.connect(ng); ng.connect(ctx.destination); ns.start(t);
  }
  window.__setRulerColor = function(hex){
    if (!rulerGroup) return;
    rulerGroup.traverse(function(o){
      if (o.isMesh && o.material && o.material.color) o.material.color.set("#" + hex);
    });
    needsRender = true;
  };
  window.__soundPing = function(){ metalHit(2400, 0.08, 0.25); };
  window.addEventListener("pointerdown", function(){ ensureAudio(); }, { passive: true });
  var KEY_POINTS = [[4,"Début"],[7,"À droite"],[9,"Caliper"],[11,"Mesure"],[12,"Zoom"],[13,"30 mm"],[15,"Retour"],[17,"15 cm"],[18,"Réglet"],[19,"Page blanche"],[20,"Entrée"],[21,"Rotation"],[22,"Éclaté"],[23,"Course"],[24,"Fin"],[25,"Boutique"]];
  var progressNav = document.getElementById("progressNav");
  var keyButtons = KEY_POINTS.map(function(kp){
    var b = document.createElement("button");
    b.className = "keypoint"; b.type = "button";
    b.style.top = ((kp[0] - PLAN_FIRST) / (PLAN_LAST - PLAN_FIRST) * 100) + "%";
    b.setAttribute("aria-label", kp[1]);
    b.innerHTML = "<span>" + kp[1] + "</span>";
    b.addEventListener("click", function(){
      introT = 1; needsRender = true; window.__restorePlan = null;
      gotoAnim = { from: planCurrent, to: kp[0], start: performance.now(),
                   dur: Math.max(350, Math.abs(kp[0] - planCurrent) / 6 * 1000) };
    });
    progressNav.appendChild(b);
    return b;
  });
  var debugPlan = null;
  (function readDebug(){
    var m = /[?&]plan=([\d.]+)/.exec(window.location.search);
    if (m) debugPlan = clamp(parseFloat(m[1]), PLAN_FIRST, PLAN_LAST);
  })();
  function applyDebugPlan(){
    if (debugPlan === null) return;
    introT = 1;
    window.scrollTo(0, (debugPlan - PLAN_FIRST) * PX_PER_PLAN);
    planCurrent = debugPlan;
  }
  window.__setPlan = function(n){
    debugPlan = clamp(n, PLAN_FIRST, PLAN_LAST);
    applyDebugPlan();
  };
  window.__planState = function(){
    return { plan: planCurrent, target: targetPlan(), intro: introT,
             opening: stateAt(planCurrent).open };
  };

  /* ---------------- Rendu ---------------- */
  var W = 1, H = 1, needsRender = true;
  function resize(){
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;                    // conteneur masqué : on attend une taille valide
    W = w; H = h;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    if (rendererText) { rendererText.setPixelRatio(dpr); rendererText.setSize(W, H, false); }
    if (rendererFocus) {
      var fs = focusEl.clientWidth || 440;
      rendererFocus.setPixelRatio(dpr);
      rendererFocus.setSize(fs, fs, false);
    }
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    needsRender = true;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener("resize", resize);
  resize();

  /* Perte de contexte GPU : message honnête, reprise au retour du contexte */
  ["gl", "glText", "glFocus"].forEach(function(id){
    var cv = document.getElementById(id);
    cv.addEventListener("webglcontextlost", function(e){
      e.preventDefault();
      showFallback("Le contexte WebGL a été perdu. Recharge la page pour reprendre.");
    });
    cv.addEventListener("webglcontextrestored", function(){
      fallbackEl.style.display = "none";
      needsRender = true;
    });
  });

  var glTextEl = document.getElementById("glText");
  /* Trace de la pointe droite du coulisseau, sillon grave sur le fond (z = -40) :
     trait sombre + lisere clair decale, actif seulement coulisseau sorti,
     fondu pendant la rentree. */
  var TRACE_MAX = 8000, traceCount = 0, traceWasOn = false, traceLast = null, traceSmooth = null;
  function makeTraceRibbon(color, opacity){
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRACE_MAX * 2 * 3), 3));
    var idx = new Uint32Array((TRACE_MAX - 1) * 6);
    for (var i = 0; i < TRACE_MAX - 1; i++) {
      var a = i * 2;
      idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);
    }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    var mat = new THREE.MeshBasicMaterial({
      color: color, transparent: true, opacity: opacity, depthWrite: false, side: THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return { geo: geo, mat: mat, mesh: mesh, baseOpacity: opacity };
  }
  var traceDark = makeTraceRibbon(0x4a453e, 0.8);
  var traceLight = makeTraceRibbon(0xffffff, 0.85);
  var tipV = new THREE.Vector3();
  function clearTrace(){
    traceCount = 0; traceLast = null; traceSmooth = null;
    [traceDark, traceLight].forEach(function(r){
      r.geo.setDrawRange(0, 0);
      r.mat.opacity = r.baseOpacity;
    });
  }
  function updateTrace(){
    var on = !!window.__traceOn;
    if (on !== traceWasOn) {
      traceWasOn = on; clearTrace();
      traceDark.mesh.visible = on; traceLight.mesh.visible = on;
    }
    if (!on || !coulisseau) return;
    if (reattach > 0) {
      traceDark.mat.opacity = traceDark.baseOpacity * (1 - reattach);
      traceLight.mat.opacity = traceLight.baseOpacity * (1 - reattach);
      traceLast = null; traceSmooth = null;
      return;
    }
    if (!detached) {
      if (traceCount > 0) clearTrace();
      return;
    }
    traceDark.mat.opacity = traceDark.baseOpacity;
    traceDark.mat.color.setHex(window.__darkMode ? 0xd8d2c4 : 0x4a453e);
    traceLight.mat.color.setHex(window.__darkMode ? 0x000000 : 0xffffff);
    traceLight.mat.opacity = traceLight.baseOpacity;
    coulisseau.updateWorldMatrix(true, false);
    tipV.set(119.76, 0, -8.53);
    coulisseau.localToWorld(tipV);
    var t = (-40 - camera.position.z) / (tipV.z - camera.position.z);
    var rawX = camera.position.x + (tipV.x - camera.position.x) * t;
    var rawY = camera.position.y + (tipV.y - camera.position.y) * t;
    var px = rawX, py = rawY;
    if (traceLast) {
      var d = Math.hypot(px - traceLast[0], py - traceLast[1]);
      if (d < 0.15) return;
      if (d > 120) { traceLast = null; return; }
    }
    if (traceCount >= TRACE_MAX) clearTrace();
    var nx = 0, ny = 1;
    if (traceLast) {
      var vx = px - traceLast[0], vy = py - traceLast[1];
      var vl = Math.hypot(vx, vy) || 1;
      nx = -vy / vl; ny = vx / vl;
    }
    function writeRibbon(r, hw, off){
      var arr = r.geo.attributes.position.array;
      var o = traceCount * 6;
      var cx = px + nx * off, cy = py + ny * off;
      arr[o] = cx + nx * hw; arr[o + 1] = cy + ny * hw; arr[o + 2] = -40;
      arr[o + 3] = cx - nx * hw; arr[o + 4] = cy - ny * hw; arr[o + 5] = -40;
      r.geo.setDrawRange(0, Math.max(0, traceCount * 6));
      r.geo.attributes.position.needsUpdate = true;
    }
    writeRibbon(traceDark, 0.55, -0.15);
    writeRibbon(traceLight, 0.28, 0.55);
    traceCount++;
    lastTraceSndAt = performance.now();
    traceLast = [px, py];
  }
  var vernierAnchor = new THREE.Vector3(-62, -7, 2); // repère réglet, zone vernier
  var anchorWorld = new THREE.Vector3(), projV = new THREE.Vector3();
  var tmpV = new THREE.Vector3();
  var lastNow = performance.now();
  var darkF = 0;

  function frame(now){
    requestAnimationFrame(frame);
    var dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    if (!started) {
      maybeStart();
      /* État de chargement : fond + chevron pulsant, aucun texte ajouté */
      chevron.style.opacity = String(0.4 + 0.25 * Math.sin(now / 380));
      renderer.render(scene, camera);
      return;
    }

    /* Intro : chute du réglet, logo lettre par lettre derrière */
    if (introT < 1) {
      introT = clamp((now - introStart) / 2300, 0, 1);
      if (window.scrollY > 6) introT = Math.min(1, introT + dt * 2.2);
    }
    var introE = 1 - Math.pow(1 - introT, 3);
    /* Le réglet se pose dans la première moitié de l'intro, le logo
       émerge ensuite de derrière lui. */
    var rulerT = clamp(introT / 0.5, 0, 1);
    var rulerE = 1 - Math.pow(1 - rulerT, 3);

    /* Refresh : reimposer la position sauvegardee pendant le chargement,
       le navigateur peut reecrire le scroll apres coup. */
    if (window.__restorePlan && performance.now() < window.__restoreUntil) {
      introT = 1; planCurrent = window.__restorePlan;
      if (Math.abs(window.scrollY - planToY(window.__restorePlan)) > 2)
        window.scrollTo(0, planToY(window.__restorePlan));
      needsRender = true;
    } else window.__restorePlan = null;
    /* Scrub lissé, réversible */
    var tp = targetPlan();
    if (window.scrollY !== lastScrollY) { lastScrollY = window.scrollY; lastScrollAt = now;
      try { localStorage.setItem("coulisse-plan", String(tp)); } catch (e) {} }
    /* Coulisseau sorti + debut de scroll : il rentre d'abord, proprement,
       le plan reste gele a 4 et le scroll est consomme. La sequence ne
       demarre qu'une fois la piece remise en place. */
    if (detached && reattach === 0 && (window.scrollY > 2 || gotoAnim)) {
      dragging = false; held = false; document.body.style.cursor = "";
      reattach = 0.0001;
    }
    /* Ouverture manuelle + debut de scroll : le coulisseau se referme
       d'abord en douceur, plan gele a 4, scroll consomme. */
    if (!detached && manualClose === 0 && manualOpen !== null && manualOpen > 0.5 &&
        planCurrent <= 4.05 && (window.scrollY > 2 || gotoAnim)) {
      dragging = false; document.body.style.cursor = "";
      manualClose = 0.0001; manualCloseFrom = manualOpen;
    }
    if (manualClose > 0) {
      manualClose = Math.min(1, manualClose + dt / 0.8);
      var mc = manualClose;
      manualOpen = manualCloseFrom * (1 - (mc * mc * mc * (mc * (mc * 6 - 15) + 10)));
      planCurrent = PLAN_FIRST; planVel = 0; tp = PLAN_FIRST;
      if (!gotoAnim) { window.scrollTo(0, 0); lastScrollY = 0; }
      needsRender = true;
      if (manualClose >= 1) { manualClose = 0; manualOpen = 0; }
    }
    else if (detached && reattach > 0) {
      reattach = Math.min(1, reattach + dt / 1.25);
      planCurrent = PLAN_FIRST; planVel = 0; tp = PLAN_FIRST;
      if (!gotoAnim) { window.scrollTo(0, 0); lastScrollY = 0; }
      needsRender = true;
    }
    else if (gotoAnim) {
      var gt = clamp((now - gotoAnim.start) / gotoAnim.dur, 0, 1);
      var ge = gt < 0.5 ? 2 * gt * gt : 1 - Math.pow(-2 * gt + 2, 2) / 2;
      planCurrent = lerp(gotoAnim.from, gotoAnim.to, ge);
      planVel = 0; needsRender = true;
      window.scrollTo(0, planToY(planCurrent));
      lastScrollY = window.scrollY; lastScrollAt = now;
      if (gt >= 1) gotoAnim = null;
    }
    else if (reduced) planCurrent = tp;
    else {
      /* Physique ressort amorti, type Lenis : inertie douce, ralentit tout seul */
      /* Pas de rattrapage : le retard sur le scroll est plafonne, l'exces
         de scroll est jete. Quand tu t'arretes, l'animation finit en
         douceur sur un court bout, pas sur tout le scroll fait. */
      if (Math.abs(tp - planCurrent) > 0.6 && !PAUSES.some(function(pz){ return tp === pz[0]; })) {
        tp = planCurrent + Math.sign(tp - planCurrent) * 0.6;
        window.scrollTo(0, planToY(tp));
        lastScrollY = window.scrollY;
      }
      /* Amortissement exponentiel type Lenis (lerp), pas de ressort :
         la vitesse suit l'ecart, l'arret est non lineaire et court.
         Tau par zone : rotation du debut rapide, lettre R lente. */
      var diff = tp - planCurrent;
      /* Vitesses demandees : tout a 6, apparition Caliper a 2, lettre R et zoom fleche rouge a 1.6.
         tau = retard max 0.6 / vitesse. */
      var tau = planCurrent < 6.5 ? 0.1
        : planCurrent < 7 ? lerp(0.1, 0.3, (planCurrent - 6.5) * 2)
        : planCurrent < 8.5 ? 0.3
        : planCurrent < 9 ? lerp(0.3, 0.375, (planCurrent - 8.5) * 2)
        : planCurrent < 13 ? 0.375
        : planCurrent < 13.5 ? lerp(0.375, 0.3, (planCurrent - 13) * 2)
        : planCurrent < 15 ? 0.3
        : planCurrent < 15.5 ? lerp(0.3, 0.375, (planCurrent - 15) * 2) : 0.375;
      var step = diff * (1 - Math.exp(-dt / tau));
      planCurrent += step;
      planVel = dt > 0 ? step / dt : 0;
      if (Math.abs(diff) < 0.0005 && Math.abs(planVel) < 0.01) { planCurrent = tp; planVel = 0; }
    }
    if (Math.abs(tp - planCurrent) < 0.0004) { planCurrent = tp; planVel = 0; }
    /* Rendu à la demande : intro finie et plan stabilisé, le GPU se repose.
       Le scroll, un resize ou une reprise de contexte réveillent le rendu. */
    var gazeTarget = (window.__shopMode || (introT >= 1 && !gotoAnim && !dragging && !detached && manualClose === 0 && Math.abs(planVel) < 0.05 && now - lastScrollAt > 500)) ? 1 : 0;
    holdF += (((dragging || detached || manualClose > 0) ? 1 : 0) - holdF) * Math.min(1, dt * 4);
    gazeF += (gazeTarget - gazeF) * Math.min(1, dt * (detached ? 8 : 3));
    gazeX += (mouseX - gazeX) * Math.min(1, dt * 5);
    gazeY += (mouseY - gazeY) * Math.min(1, dt * 5);
    if (gazeF > 0.01 || dragging || detached || (holdF > 0.01 && holdF < 0.99)) needsRender = true;
    if (slideGain && audioCtx) {
      var openNow = coulisseau ? coulisseau.position.x : 0;
      var slideSpeed = dt > 0 ? Math.abs(openNow - prevOpenSnd) / dt : 0;
      prevOpenSnd = openNow;
      var tracing = detached && reattach === 0 && window.__traceOn && now - lastTraceSndAt < 120;
      var target = !window.__soundOn ? 0 :
        tracing ? 0.05 :
        (!detached && slideSpeed > 1.5) ? Math.min(0.07, slideSpeed * 0.0022) : 0;
      slideGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.03);
      slideFilter.frequency.setTargetAtTime(4200 + Math.min(3600, slideSpeed * 90), audioCtx.currentTime, 0.05);
    }
    var mh = document.getElementById("menuHint");
    if (mh) mh.style.opacity = planCurrent <= 4.05 ? "0.85" : "0";
    if (introT >= 1 && planCurrent === tp && !needsRender) return;
    needsRender = false;

    shopF += ((window.__shopMode ? 1 : 0) - shopF) * Math.min(1, dt * 4);
    if (shopF > 0.001 && shopF < 0.999) needsRender = true;
    var shopEase = smooth(clamp(shopF, 0, 1));
    var sA = Object.assign({}, stateAt(planCurrent));
    var sB = stateAt(PLAN_FIRST);
    var s = {};
    for (var sk in sB) s[sk] = lerp(sA[sk], sB[sk], shopEase);
    if (planCurrent > 19.05) s.dark = 0;     // le blanc couvre tout : on repasse en fond clair sans transition visible

    /* Grande ouverture manuelle : le corps glisse vers la droite pour
       garder la machoire dans l'ecran, puis se recentre des que le
       coulisseau est arrache, referme ou que le scroll demarre. */
    var shiftTarget = (detached && reattach > 0)
      ? (reattach < 0.2 ? 42 : openShift)
      : (!detached && manualOpen !== null && planCurrent <= 4.05)
      ? clamp((manualOpen - 40) * 1.15, 0, 65) : 0;
    var shiftSpeed = (detached && reattach >= 0.2) ? 0 : (detached ? 8 : 14);
    openShift += (shiftTarget - openShift) * Math.min(1, dt * shiftSpeed);
    if (Math.abs(openShift) > 0.01) needsRender = true;

    /* Réglet */
    var fallE = planCurrent > 14 ? smooth(clamp(planCurrent - 14, 0, 1)) : 1;
    /* Boutique : le réglet est centré dans son cadre gris (centre à 33,5 vw sur bureau) et
       réduit si besoin pour y tenir, quel que soit le format de l'écran. Sur mobile (<= 700 px),
       le cadre est centré et le réglet agrandi. */
    var narrowShop = window.innerWidth <= 700;
    var shopAsp = W / H, shopDist = STATES[0].camD * (shopAsp < 1.55 ? Math.min(1.55 / shopAsp, 3.4) : 1);
    var pxPerUnit = (H / 2) / (Math.tan(THREE.MathUtils.degToRad(16)) * shopDist);
    var shopShiftX = narrowShop ? 0 : (0.165 * W) / pxPerUnit;
    var shopScale = narrowShop ? 1.38 : Math.min(0.95, (0.50 * W) / (155 * pxPerUnit));
    rulerGroup.position.set(s.rx + openShift - shopF * shopShiftX, s.ry + (1 - rulerE) * 185 + (1 - fallE) * 185 + shopF * (narrowShop ? 0 : 8), 0);
    rulerGroup.scale.setScalar(lerp(1, shopScale, shopF));
    rulerGroup.rotation.set(
      THREE.MathUtils.degToRad(s.tiltX * (1 - holdF) * (1 - shopF) - (1 - rulerE) * 360 - (1 - fallE) * 360) - gazeY * 0.09 * gazeF,
      THREE.MathUtils.degToRad(s.tiltY * (1 - holdF) * (1 - shopF) - (1 - rulerE) * 16) + gazeX * 0.14 * gazeF,
      THREE.MathUtils.degToRad(s.rz - (1 - rulerE) * 14)
    );
    if (coulisseau) {
      if (detached) {
        needsRender = true;
        if (!_ray) { _ray = new THREE.Raycaster(); _pt = new THREE.Vector3(); _plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -6); _ndc = new THREE.Vector2(); _basisQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0))); _zAxis = new THREE.Vector3(0, 0, 1); _targetQ = new THREE.Quaternion(); }
        if (reattach > 0) {
          /* Rentree propre en deux temps : alignement horizontal face au
             reglet, decale a gauche dans l'axe de la rainure, puis
             glissement vers la droite jusqu'en place, z qui se repose. */
          if (!reStart) reStart = { x: coulisseau.position.x, y: coulisseau.position.y, z: coulisseau.position.z, r: Math.atan2(Math.sin(detRot), Math.cos(detRot)) };
          var finalX = rulerGroup.position.x - 67.5;
          var finalY = rulerGroup.position.y - 12.5;
          var stageX = finalX - 110;
          var reAng = 0;
          if (reattach < 0.55) {
            var ra = smooth(reattach / 0.55);
            coulisseau.position.x = lerp(reStart.x, stageX, ra);
            coulisseau.position.y = lerp(reStart.y, finalY, ra);
            coulisseau.position.z = lerp(reStart.z, 0.5, ra);
            reAng = reStart.r * (1 - ra);
          } else {
            var rb0 = clamp((reattach - 0.55) / 0.45, 0, 1);
            var rb = rb0 * rb0 * rb0 * (rb0 * (rb0 * 6 - 15) + 10);
            coulisseau.position.x = lerp(stageX, finalX, rb);
            coulisseau.position.y = finalY;
            coulisseau.position.z = 0.5;
          }
          _targetQ.setFromAxisAngle(_zAxis, reAng).multiply(_basisQ);
          coulisseau.quaternion.copy(_targetQ);
          if (reattach >= 1) {
            coulisseauParent.add(coulisseau);
            coulisseau.position.set(0, 0, 0); coulisseau.rotation.set(0, 0, 0);
            detached = false; reattach = 0; metalHit(2800, 0.14, 0.3); bWorld = null; bBody = null; bGround = null; bMouseJoint = null; reStart = null; manualOpen = 0;
            if (gotoAnim) { gotoAnim.from = PLAN_FIRST; gotoAnim.start = now; }
          }
        } else if (typeof Box2D !== "undefined") {
          if (!bWorld) {
            var b2Vec2 = Box2D.Common.Math.b2Vec2;
            var b2BodyDef = Box2D.Dynamics.b2BodyDef;
            var b2Body = Box2D.Dynamics.b2Body;
            var b2FixtureDef = Box2D.Dynamics.b2FixtureDef;
            var b2PolygonShape = Box2D.Collision.Shapes.b2PolygonShape;
            bWorld = new Box2D.Dynamics.b2World(new b2Vec2(0, 10), true);
            /* Murs sur les bords visibles du plan z = 6, comme Google Gravity */
            var aspectP = W / H;
            var distScaleP = aspectP < 1.55 ? Math.min(1.55 / aspectP, 3.4) : 1;
            var halfH = Math.tan(THREE.MathUtils.degToRad(16)) * (s.camD * distScaleP - 6) - 4;
            var halfW = halfH * aspectP;
            var cx = s.camX, cy = s.camY;
            var groundDef = new b2BodyDef();
            groundDef.type = b2Body.b2_staticBody;
            groundDef.position.Set(0, 0);
            bGround = bWorld.CreateBody(groundDef);
            var wallFix = new b2FixtureDef();
            wallFix.density = 0; wallFix.friction = 0.5; wallFix.restitution = 0.2;
            var addWall = function(wx, wy, hx, hy){
              wallFix.shape = new b2PolygonShape();
              wallFix.shape.SetAsOrientedBox(hx / PHYS_SCALE, hy / PHYS_SCALE,
                new b2Vec2(wx / PHYS_SCALE, -wy / PHYS_SCALE), 0);
              bGround.CreateFixture(wallFix);
            };
            addWall(cx, cy - halfH - 10, halfW + 20, 10);        /* sol */
            addWall(cx, cy + halfH + 10, halfW + 20, 10);        /* plafond */
            addWall(cx - halfW - 10, cy, 10, halfH + 20);        /* gauche */
            addWall(cx + halfW + 10, cy, 10, halfH + 20);        /* droite */
            var bodyDef = new b2BodyDef();
            bodyDef.type = b2Body.b2_dynamicBody;
            bodyDef.position.Set(detX / PHYS_SCALE, -detY / PHYS_SCALE);
            bodyDef.angle = -detRot;
            bodyDef.allowSleep = true;
            bBody = bWorld.CreateBody(bodyDef);
            /* Piece reelle : x -10 a 119.76, y 0 a 25 depuis l'origine.
               Deux boites, machoire plus dense, centre de gravite a x = 50. */
            var fixDef = new b2FixtureDef();
            fixDef.friction = 0.5; fixDef.restitution = 0.2;
            fixDef.density = 1.4;
            fixDef.shape = new b2PolygonShape();
            fixDef.shape.SetAsOrientedBox(20 / PHYS_SCALE, 12.5 / PHYS_SCALE,
              new b2Vec2(-40 / PHYS_SCALE, 0), 0);
            bBody.CreateFixture(fixDef);
            fixDef.density = 1.0;
            fixDef.shape = new b2PolygonShape();
            fixDef.shape.SetAsOrientedBox(44.88 / PHYS_SCALE, 12.5 / PHYS_SCALE,
              new b2Vec2(24.88 / PHYS_SCALE, 0), 0);
            bBody.CreateFixture(fixDef);
            physAcc = 0;
          }
          if (held) {
            _ndc.set(mouseX, -mouseY); _ray.setFromCamera(_ndc, camera);
            _ray.ray.intersectPlane(_plane, _pt);
            if (!bMouseJoint) {
              var gc = Math.cos(detRot), gs = Math.sin(detRot);
              var anchorX = detX + (grabDX - CG_X) * gc - (grabDY - CG_Y) * gs;
              var anchorY = detY + (grabDX - CG_X) * gs + (grabDY - CG_Y) * gc;
              var jointDef = new Box2D.Dynamics.Joints.b2MouseJointDef();
              jointDef.bodyA = bGround;
              jointDef.bodyB = bBody;
              jointDef.target.Set(anchorX / PHYS_SCALE, -anchorY / PHYS_SCALE);
              jointDef.collideConnected = true;
              jointDef.maxForce = 300 * bBody.GetMass();
              jointDef.frequencyHz = 5;
              jointDef.dampingRatio = 0.7;
              bMouseJoint = bWorld.CreateJoint(jointDef);
              bBody.SetAwake(true);
            }
            if (!_targetVec) _targetVec = new Box2D.Common.Math.b2Vec2(0, 0);
            _targetVec.Set(_pt.x / PHYS_SCALE, -_pt.y / PHYS_SCALE);
            bMouseJoint.SetTarget(_targetVec);
          } else if (bMouseJoint) {
            bWorld.DestroyJoint(bMouseJoint); bMouseJoint = null;
          }
          if (bMouseJoint || bBody.IsAwake()) {
            physAcc = Math.min(physAcc + dt, 0.05);
            while (physAcc >= 1 / 60) {
              bWorld.Step(1 / 60, 10, 10);
              bWorld.ClearForces();
              physAcc -= 1 / 60;
            }
            var bp = bBody.GetPosition();
            detX = bp.x * PHYS_SCALE; detY = -bp.y * PHYS_SCALE; detRot = -bBody.GetAngle();
            var vyNow = bBody.GetLinearVelocity().y;
            if (prevVy > 2.2 && vyNow < prevVy - 2.2 && now - lastImpactAt > 180) {
              lastImpactAt = now;
              metalHit(700 + Math.random() * 500, Math.min(0.25, prevVy * 0.045), 0.35);
            }
            prevVy = vyNow;
          }
          var fc = Math.cos(detRot), fs = Math.sin(detRot);
          coulisseau.position.x = detX - CG_X * fc + CG_Y * fs;
          coulisseau.position.y = detY - CG_X * fs - CG_Y * fc;
          detZ += (6 - detZ) * Math.min(1, dt * 7);
          coulisseau.position.z = detZ;
          _targetQ.setFromAxisAngle(_zAxis, detRot).multiply(_basisQ);
          coulisseau.quaternion.copy(_targetQ);
        }
      } else {
        coulisseau.position.y = 0; coulisseau.rotation.z = 0;
        coulisseau.position.x = -(window.__shopMode ? 0 : (manualOpen !== null && planCurrent <= 4.05) ? manualOpen : (planCurrent > 14 && planCurrent <= 19.01 ? lerp(55, 0, smooth(clamp((clamp(planCurrent - 14, 0, 1) - 0.4) / 0.6, 0, 1))) : s.open));
        /* Indication de depart : petite fleche vers la gauche, le coulisseau
           bouge un peu en meme temps, jusqu'a la premiere prise ou au scroll. */
        var hintEl = document.getElementById("pullHint");
        if (hintEl) {
          var hintOn = !window.__shopMode && introT >= 1 && planCurrent <= 4.05 && manualOpen === null && !detached && !dragging;
          if (hintOn) {
            var hintK = 0.5 - 0.5 * Math.cos(performance.now() / 2300 * Math.PI * 2);
            coulisseau.position.x -= hintK * 7;
            var hv = new THREE.Vector3(coulisseau.position.x - 96, 1, 0);
            rulerGroup.localToWorld(hv); hv.project(camera);
            hintEl.style.left = ((hv.x * 0.5 + 0.5) * W - 22) + "px";
            hintEl.style.top = ((-hv.y * 0.5 + 0.5) * H - 12) + "px";
            hintEl.style.transform = "translateX(" + (-hintK * 16).toFixed(1) + "px)";
            hintEl.style.opacity = "0.85";
          } else hintEl.style.opacity = "0";
        }
      }
    }

    /* Vue éclatée : les trois plaques s'écartent le long de l'épaisseur (axe Y du modèle) */
    if (partBati) partBati.position.y = -16 * s.expl;
    if (partSup) partSup.position.y = 16 * s.expl;

    /* Logo : plan basculé haut vers nous, inverse du crawl Star Wars.
       Intro : il émerge de derrière le réglet en montant et en
       grandissant, masqué par le corps du réglet (z = -30, test de
       profondeur), jusqu'à être entier au-dessus du réglet. */
    var logoT = clamp((introT - 0.38) / 0.62, 0, 1);
    var logoE = 1 - Math.pow(1 - logoT, 3);
    var logoScale = lerp(0.42, 1.06, logoE) * (1 - shopF * 0.42);
    var logoRise = lerp(-36, 0, logoE);   // centre caché derrière le réglet au départ
    /* Boutique : cible ecran 82% x 15%, inverse du transform CSS
       de .stage (translate -20%/2%, scale .66, origine centre),
       puis unproject sur le plan z = -15. Avis Gemini 20/12. */
    var baseLogoY = s.logoY + logoRise + holdF * 16;
    if (shopF > 0.001) {
      var lx = (narrowShop ? 0.5 : 0.82) * W;
      var ly = (narrowShop ? 0.13 : 0.15) * H;
      var vec = new THREE.Vector3((lx / W) * 2 - 1, -((ly / H) * 2 - 1), 0.5);
      vec.unproject(camera);
      var dir = vec.sub(camera.position).normalize();
      var dist = (-15 - camera.position.z) / dir.z;
      var target = camera.position.clone().add(dir.multiplyScalar(dist));
      logoPivot.position.x = target.x * shopF;
      logoPivot.position.y = baseLogoY + (target.y - baseLogoY) * shopF;
      logoPivot.position.z = -30 + shopF * 15;
    } else {
      logoPivot.position.x = 0;
      logoPivot.position.y = baseLogoY;
      logoPivot.position.z = -30;
    }
    logoPivot.rotation.x = THREE.MathUtils.degToRad(s.logoTilt * logoE * (1 - holdF) * (1 - shopF));   // penche en avant, haut vers nous
    /* Échelle autour du centre du logo (1000, 250 en unités SVG) */
    logoGroup.scale.set(
      LOGO_SCALE * logoScale, -LOGO_SCALE * logoScale, LOGO_SCALE * logoScale
    );
    logoGroup.position.set(-86 * logoScale, 21.5 * logoScale, 0);
    logoGroup.visible = s.logoO > 0.01 || introT < 1;
    var logoOpacity = clamp(logoT / 0.12, 0, 1) * s.logoO;
    logoLetters.forEach(function(mesh){
      mesh.material.opacity = logoOpacity;
    });

    /* Texte : invisible tant que le coulisseau n'est pas sorti (plan 7),
       puis le mot entier grandit d'entre les mors, ancré sur la dernière
       lettre qui suit donc le mot au lieu de rester derrière le réglet. */
    var texAnchor = clamp(planCurrent - 12, 0, 1);
    texGroup.position.x = planCurrent < 9 ? s.tX : lerp(109, s.tX, texAnchor);
    texGroup.position.y = planCurrent < 9 ? s.tY : lerp(GAP.y + 6, s.tY, texAnchor);
    textGroup.position.z = planCurrent < 9 ? -7 : 7;
    textGroup.position.x = s.tX;
    textGroup.position.y = s.tY;
    textGroup.rotation.z = THREE.MathUtils.degToRad(s.textRot);
    var emerge = clamp(planCurrent - 7, 0, 1);
    var textScale = 1;   // taille pleine, le texte slide depuis la droite, clippé par le réglet
    textGroup.scale.set(textScale, textScale, 1);
    /* Clipping au bord du réglet seulement pendant l'émergence, ensuite
       la dernière lettre entière reste visible avec le mot. */
    var verticalPhase = s.rz < -40 && planCurrent < 9;
    clipPlane.constant = verticalPhase ? 183 : 1e6;
    var textOpacity = (planCurrent < 7 ? 0 : 1) * (1 - shopEase);
    var closeT = clamp(planCurrent - 10, 0, 1);
    var arrowScale = ((planCurrent > 10 && planCurrent < 11) ? Math.sin(closeT * Math.PI) : 0) * (1 - shopEase);
    arrowLeft.visible = arrowRight.visible = arrowScale > 0.02;
    arrowLeft.scale.set(Math.max(arrowScale,0.001), Math.max(arrowScale,0.001), 1);
    arrowRight.scale.set(-Math.max(arrowScale,0.001), Math.max(arrowScale,0.001), 1);
    arrowLeft.position.x = lerp(-175, -118, smooth(closeT));
    arrowRight.position.x = lerp(190, 133, smooth(closeT));
    letters.forEach(function(L){
      var shift = L.isLast ? 0 : s.texShift;
      L.mesh.position.set(L.mesh.userData.relX + shift, L.mesh.userData.relY, 0);
      var o = textOpacity * (L.isLast ? 1 : s.texO);
      L.mesh.material.opacity = o;
      L.mesh.visible = o > 0.004;
    });

    /* Fond, caméra : la page passe en noir et gris au plan 13 */
    darkF += ((window.__darkMode ? 1 : 0) - darkF) * Math.min(1, dt * 5);
    scene.background.copy(BG_WARM).lerp(BG_DARK, Math.max(s.dark, darkF));
    logoLetters.forEach(function(m){ m.material.color.setScalar(darkF); });
    arrowMat.color.setHex(0x16150f).lerp(new THREE.Color(0xf2efe8), darkF);
    letters.forEach(function(L){ L.mesh.material.color.setScalar(1 + darkF * 12); });
    renderer.toneMappingExposure = 1 + 0.9 * s.dark;
    canvas.style.filter = s.dark > 0.01
      ? "grayscale(" + s.dark.toFixed(3) + ") brightness(" + (1 - 0.42 * s.dark).toFixed(3) + ")"
      : "";
    var aspect = W / H;
    var distScale = aspect < 1.55 ? Math.min(1.55 / aspect, 3.4) : 1;
    camera.position.set(s.camX, s.camY, s.camD * distScale);
    camera.lookAt(s.camX, s.camY, 0);

    chevron.style.opacity = String(s.chev * introE);
    bar.style.transform = "scaleY(" + ((planCurrent - PLAN_FIRST) / (PLAN_LAST - PLAN_FIRST)).toFixed(4) + ")";
    keyButtons.forEach(function(b, idx){ b.classList.toggle("active", Math.abs(planCurrent - KEY_POINTS[idx][0]) < 0.5); });

    updateTrace();
    renderer.render(scene, camera);

    /* Texte net par-dessus la page assombrie, il échappe au noir et gris */
    if (s.dark > 0.01) {
      ensureTextRenderer();
      glTextEl.style.opacity = String(clamp(s.dark, 0, 1) * (1 - shopEase));
      var bgSave = scene.background;
      scene.background = null;
      rulerGroup.visible = false;
      logoPivot.visible = false;
      backdrop.visible = false;
      rendererText.render(scene, camera);
      rulerGroup.visible = true;
      logoPivot.visible = true;
      backdrop.visible = true;
      scene.background = bgSave;
    } else {
      glTextEl.style.opacity = "0";
    }

    /* Focus vernier : le noir arrive des bords, cercle clair central */
    focusEl.style.opacity = "0";
    var p13r = clamp(planCurrent - 12, 0, 1); var p13 = p13r < 0.32 ? p13r / 0.8 : (p13r < 0.52 ? 0.4 : 0.4 + (p13r - 0.52) / 0.48 * 0.6);
    var p14 = smooth(clamp(planCurrent - 13, 0, 1));
    measureEl.style.transform = "scale(" + (1 + 11 * p14).toFixed(3) + ")";
    measureEl.style.opacity = String((1 - smooth(clamp((p14 - 0.55) / 0.25, 0, 1))) * (1 - shopEase));
    measureEl.style.display = planCurrent >= 14 ? "none" : "";
    var p3 = clamp((p13 - 0.45) / 0.35, 0, 1), pmm = clamp((p13 - 0.65) / 0.3, 0, 1);
    var pArrowOut = smooth(clamp((p13 - 0.45) / 0.18, 0, 1));
    redArrowEl.style.opacity = String(smooth(clamp(p13 / 0.18, 0, 1)) * (1 - shopEase));
    redArrowEl.style.transformOrigin = "100% 50%";
    redArrowEl.style.transform = "translateX(" + (-70 * (1 - smooth(clamp(p13 / 0.35, 0, 1))) + 5 * pArrowOut).toFixed(1) + "px) scaleX(" + (1 - pArrowOut).toFixed(3) + ")";
    m3El.style.opacity = String(smooth(p3) * (1 - shopEase));
    m3El.style.transform = "translate(" + (-160 * (1 - smooth(p3))).toFixed(1) + "px,-50%)";
    mmmEl.style.opacity = String(smooth(pmm) * (1 - shopEase));
    mmmEl.style.transform = "translateX(" + (160 * (1 - smooth(pmm))).toFixed(1) + "px)";
    m0El.style.opacity = String(smooth(clamp((p13 - 0.45) / 0.4, 0, 1)) * (1 - shopEase));
    m0El.style.background = "rgba(17,17,16," + smooth(clamp((p13 - 0.45) / 0.45, 0, 1)).toFixed(3) + ")";
    vernierRed.material.opacity = 0;
    var p16 = clamp(planCurrent - 15, 0, 1), p17 = clamp(planCurrent - 16, 0, 1);
    cmLineEl.style.opacity = String(smooth(clamp((p16 - 0.5) / 0.5, 0, 1)));
    var zv = new THREE.Vector3(-82.3, -14, 0);
    rulerGroup.localToWorld(zv); zv.project(camera);
    var zeroX = (zv.x * 0.5 + 0.5) * W, zeroY = (-zv.y * 0.5 + 0.5) * H;
    cmLineEl.style.transform = "none";
    var dotSize = lerp(22, 5, clamp(p17 * 10, 0, 1));
    cmLineEl.style.height = dotSize.toFixed(1) + "px";
    cmLineEl.style.borderRadius = (dotSize / 2).toFixed(1) + "px";
    cmLineEl.style.top = (zeroY + 8 - (dotSize - 5) / 2).toFixed(1) + "px";
    if (p17 < 0.005) {
      cmLineEl.style.width = dotSize.toFixed(1) + "px";
      cmLineEl.style.left = (zeroX + 45 - dotSize / 2).toFixed(1) + "px";
    } else {
      cmLineEl.style.width = Math.max(5, W / 2 - zeroX - 45).toFixed(1) + "px";
      cmLineEl.style.left = (zeroX + 45).toFixed(1) + "px";
    }
    cmNumEl.style.opacity = String(smooth(clamp((p16 - 0.5) / 0.5, 0, 1)));
    cmNumEl.textContent = (p17 * 15).toFixed(1).replace(".", ",") + " cm";
    var p18 = clamp(planCurrent - 17, 0, 1);
    wordEl.style.opacity = (planCurrent > 17 && planCurrent < 19.2) ? String(1 - shopEase) : "0";
    document.getElementById("blackFill").style.display = planCurrent > 17 ? "none" : "";
    var p19 = smooth(clamp(planCurrent - 18, 0, 1));
    wordEl.style.transform = "translate(-50%,-50%) scale(" + (1 + p19 * 60) + ")";
    if (p19 > 0) wordEl.style.clipPath = "none";
    var wf=document.getElementById("whiteFill"); wf.style.opacity = p19 > 0.8 ? String(1 - smooth(clamp((planCurrent - 19.15) / 0.6, 0, 1))) : "0"; wf.style.clipPath = "inset(0 " + ((1 - clamp((p19 - 0.8) / 0.2, 0, 1)) * 100) + "% 0 0)"; wordEl.style.transformOrigin = "calc(50% + 0.556em) 50%";
    var rv = new THREE.Vector3(77.5, 0, 0);
    rulerGroup.localToWorld(rv); rv.project(camera);
    var edgeX = (rv.x * 0.5 + 0.5) * W + stage.getBoundingClientRect().left;
    var wr = wordEl.getBoundingClientRect();
    if (planCurrent <= 18) wordEl.style.clipPath = "inset(0 0 0 " + Math.min(wr.width, Math.max(0, edgeX - wr.left)).toFixed(1) + "px)"; else wordEl.style.clipPath = "none";
    cmLineEl.style.opacity = String(smooth(clamp((p16 - 0.5) / 0.5, 0, 1)) * (1 - smooth(clamp(p18 / 0.15, 0, 1))) * (1 - shopEase));
    cmNumEl.style.opacity = cmLineEl.style.opacity;
    textGroup.visible = planCurrent < 14;
    if (s.circle > 0.01 && planCurrent <= 14.05) {
      var rad = lerp(Math.hypot(W, H) / 2, Math.min(215, W * 0.20), clamp(s.circle, 0, 1));
      rad = lerp(rad, 0, smooth(clamp((planCurrent - 13) / 0.5, 0, 1)));
      
      blackFillEl.style.background =
        "radial-gradient(circle at 50% 50%, transparent " + rad.toFixed(1) + "px, #111110 " + (rad + 1).toFixed(1) + "px)";
    } else {
      blackFillEl.style.background = "transparent";
    }

    /* Chapitre final : légendes, compteur de course, appel à l'action */
    var shopK = 1 - shopEase;
    var capOp = 0, capTxt = null;
    for (var ci = 0; ci < CAPTIONS.length; ci++) {
      var CP = CAPTIONS[ci];
      var co = smooth(clamp((planCurrent - CP.a) / 0.25, 0, 1)) * (1 - smooth(clamp((planCurrent - (CP.b - 0.25)) / 0.25, 0, 1)));
      if (co > capOp) { capOp = co; capTxt = CP.t; }
    }
    if (capTxt !== null && capEl.textContent !== capTxt) capEl.textContent = capTxt;
    capEl.style.opacity = String(capOp * shopK);
    if (outroEl) { var outOp = clamp((planCurrent - 24.55) / 0.4, 0, 1) * shopK; outroEl.style.opacity = String(outOp); outroEl.style.visibility = outOp > 0.02 ? "visible" : "hidden"; outroEl.inert = outOp <= 0.5; }
    var sw = smooth(clamp((planCurrent - 22.4) / 0.3, 0, 1)) * (1 - smooth(clamp((planCurrent - 23.1) / 0.3, 0, 1)));
    sweepEl.style.opacity = String(sw * shopK);
    if (sw > 0.01) sweepVal.textContent = Math.max(0, s.open).toFixed(1).replace(".", ",");
  }
  requestAnimationFrame(frame);
}, 30);
