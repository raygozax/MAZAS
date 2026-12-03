/* Ensamble de Mazas — app de captura para teléfono */
(function () {
  "use strict";
  var K_REG = "em_registros", K_BORR = "em_borrador", K_NOM = "em_nombre", K_SES = "em_sesion";
  // Usuarios de acceso: contraseña guardada como huella SHA-256 con sal (no en texto).
  var USUARIOS = {
      "admin": {
          "sal": "6bce54a95070c917",
          "hash": "ee65533f3fb547399314aaab944fb86e353894d9bbebce488387d303502d7af4"
      },
      "raygoza": {
          "sal": "547c56c0da3f47a8",
          "hash": "4e7ed8dde4475c308a7d0b59de8ebf84270551dcdcc8753a85a36adb5d4e7ee6"
      },
      "maquinados": {
          "sal": "15fdca8967c27247",
          "hash": "e1a90d13ec0b545dcce8162bbbf198324b0204a91a668101838fe39982827f40"
      }
  };
  var usuario = null;
  var datos, idActual = null, res = null, tm = null;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  // ------------------------------------------------------------ almacenamiento
  function leer(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function escribir(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { aviso("No se pudo guardar en el teléfono: " + e.message); return false; }
  }
  function registros() { return leer(K_REG, []); }
  function nombre() { return usuario ? leer(K_NOM + "_" + usuario, "") : ""; }

  function aviso(t) {
    var a = $("#aviso"); a.textContent = t; a.style.display = "block";
    clearTimeout(aviso._t); aviso._t = setTimeout(function () { a.style.display = "none"; }, 2600);
  }

  // fechas dd/mm/aaaa <-> aaaa-mm-dd
  function aIso(t) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t || ""); return m ? m[3] + "-" + m[2] + "-" + m[1] : ""; }
  function deIso(t) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; }

  function completar(d) {
    var base = CM.datosVacios();
    Object.keys(d || {}).forEach(function (k) { base[k] = d[k]; });
    var aj = base.ajustes || [];
    for (var i = 0; i < 4; i++) {
      var a = aj[i] || {};
      aj[i] = { longitud: a.longitud || "", casco: (a.casco || []).concat(["", "", "", ""]).slice(0, 4),
        flecha: (a.flecha || []).concat(["", "", "", ""]).slice(0, 4) };
    }
    base.ajustes = aj;
    base.lecturas = (base.lecturas || []).concat(["", "", "", ""]).slice(0, 4);
    var chk = base.checklist || {};
    CM.CHECKLIST.forEach(function (c) { if (!chk[c[0]]) chk[c[0]] = { estado: "", obs: "" }; });
    base.checklist = chk;
    return base;
  }

  // ------------------------------------------------------------ construcción de la interfaz
  function opciones(sel, lista) {
    sel.innerHTML = lista.map(function (v) { return '<option value="' + CM.esc(v) + '">' + (CM.esc(v) || "—") + "</option>"; }).join("");
  }

  function construir() {
    $("#logo").src = window.LOGO_LETRAS;
    $("#nota-mat").textContent = CM.NOTA_MATERIAL;
    $("#ver").textContent = "v" + CM.VERSION;
    $("#ver2").textContent = "Versión " + CM.VERSION + ".";
    opciones($("#sel-tipo"), [""].concat(CM.TIPOS_MAZA));
    opciones($("#sel-cal"), CM.CALENTAMIENTO);
    opciones($("#sel-res"), CM.RESULTADOS_ENSAMBLE);

    var html = "";
    for (var j = 0; j < 4; j++) {
      var L = CM.LETRAS[j];
      html += '<div class="tarjeta ajuste" data-j="' + j + '">' +
        '<div class="ajuste-tit"><h2>Ajuste ' + L + '</h2><span class="chip" id="est-' + j + '"></span></div>' +
        '<label class="c">Longitud (in)</label><input data-aj="' + j + '" data-f="longitud" inputmode="decimal">' +
        '<h3>Casco (barreno medido)</h3><div class="fila4">' +
        campo(j, "casco", 0, "Vertical 1") + campo(j, "casco", 1, "Horizontal 1") +
        campo(j, "casco", 2, "Vertical 2") + campo(j, "casco", 3, "Horizontal 2") + "</div>" +
        '<div class="res">' +
        '<div class="grande"><small>Flecha máx. (nominal)</small><b id="o-max-' + j + '">—</b></div>' +
        '<div class="grande"><small>Flecha mínima</small><b id="o-min-' + j + '">—</b></div>' +
        '<div><small>Casco menor (base)</small><b id="o-men-' + j + '">—</b></div>' +
        '<div><small>Interferencia</small><b id="o-int-' + j + '">—</b></div>' +
        '<div><small>Ovalidad</small><b id="o-ova-' + j + '">—</b></div>' +
        '<div><small>L / D</small><b id="o-ld-' + j + '">—</b></div></div>' +
        "<details><summary>Flecha real medida (opcional)</summary><div class=\"fila4\" style=\"margin-top:6px\">" +
        campo(j, "flecha", 0, "Vertical 1") + campo(j, "flecha", 1, "Horizontal 1") +
        campo(j, "flecha", 2, "Vertical 2") + campo(j, "flecha", 3, "Horizontal 2") + "</div>" +
        '<div class="res"><div><small>Promedio real</small><b id="o-fp-' + j + '">—</b></div>' +
        '<div><small>Interferencia real</small><b id="o-ir-' + j + '">—</b></div></div></details></div>';
    }
    $("#cont-ajustes").innerHTML = html;

    $("#tb-marcas").innerHTML = CM.NOMBRES_MARCAS.map(function (nm, m) {
      return "<tr><td><b>" + nm + '</b></td><td id="mk-f-' + m + '"></td><td id="mk-mn-' + m + '"></td><td id="mk-mx-' + m +
        '"></td><td><input data-lect="' + m + '" inputmode="decimal"><div class="mini" id="mk-r-' + m + '"></div></td></tr>';
    }).join("");

    $("#cont-check").innerHTML = CM.CHECKLIST.map(function (c, i) {
      return '<div class="check" data-ck="' + c[0] + '"><p>' + (i + 1) + ". " + CM.esc(c[1]) + "</p>" +
        '<div class="seg"><button data-e="Sí" class="si">Sí</button><button data-e="No" class="no">No</button><button data-e="N/A" class="na">N/A</button></div>' +
        '<input data-ckobs="' + c[0] + '" placeholder="Observación (opcional)"></div>';
    }).join("");

    // eventos
    document.addEventListener("input", alCambiar);
    document.addEventListener("change", alCambiar);
    $$("#seg-interf button").forEach(function (b) { b.onclick = function () { datos.interferencia = b.dataset.v; pintarForm(); recalc(); }; });
    $$("#seg-n button").forEach(function (b) { b.onclick = function () { datos.n_ajustes = parseInt(b.dataset.v, 10); pintarForm(); recalc(); }; });
    $$("#cont-check .check").forEach(function (div) {
      $$("button", div).forEach(function (b) {
        b.onclick = function () {
          var it = datos.checklist[div.dataset.ck];
          it.estado = it.estado === b.dataset.e ? "" : b.dataset.e;
          pintarCheck(); recalc();
        };
      });
    });
    $$("#nav button").forEach(function (b) { b.onclick = function () { ir(b.dataset.v); }; });
    $("#o-graf").onclick = function () { if (res && res.activos.length) verGraficaGrande(); };
    window.addEventListener("resize", function () { if (res) pintarGrafica(); });
  }

  function campo(j, f, i, et) {
    return '<div><label class="c">' + et + '</label><input data-aj="' + j + '" data-f="' + f + '" data-i="' + i + '" inputmode="decimal"></div>';
  }

  function ir(v) {
    $$(".vista").forEach(function (s) { s.classList.toggle("activa", s.id === "v-" + v); });
    $$("#nav button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === v); });
    if (v === "guardados") pintarGuardados();
    if (v === "presion") pintarGrafica();
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ datos <-> formulario
  function alCambiar(e) {
    var t = e.target;
    if (!t || !datos) return;
    if (t.dataset.k) {
      datos[t.dataset.k] = t.dataset.fecha ? deIso(t.value) : t.value;
    } else if (t.dataset.aj !== undefined) {
      var a = datos.ajustes[+t.dataset.aj];
      if (t.dataset.f === "longitud") a.longitud = t.value; else a[t.dataset.f][+t.dataset.i] = t.value;
    } else if (t.dataset.lect !== undefined) {
      datos.lecturas[+t.dataset.lect] = t.value;
    } else if (t.dataset.ckobs) {
      datos.checklist[t.dataset.ckobs].obs = t.value;
    } else return;
    clearTimeout(tm); tm = setTimeout(recalc, 120);
  }

  function pintarForm() {
    $$("[data-k]").forEach(function (el) {
      var v = datos[el.dataset.k]; v = v === undefined || v === null ? "" : String(v);
      el.value = el.dataset.fecha ? aIso(v) : v;
    });
    $$("[data-aj]").forEach(function (el) {
      var a = datos.ajustes[+el.dataset.aj];
      el.value = el.dataset.f === "longitud" ? a.longitud : a[el.dataset.f][+el.dataset.i];
    });
    $$("[data-lect]").forEach(function (el) { el.value = datos.lecturas[+el.dataset.lect] || ""; });
    $$("[data-ckobs]").forEach(function (el) { el.value = datos.checklist[el.dataset.ckobs].obs || ""; });
    var vi = (CM.leerNum(datos.interferencia) || 0.0005).toFixed(4);
    $$("#seg-interf button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === vi); });
    var n = parseInt(datos.n_ajustes, 10) || 4;
    $$("#seg-n button").forEach(function (b) { b.classList.toggle("on", +b.dataset.v === n); });
    $$(".ajuste").forEach(function (c) { c.style.display = +c.dataset.j < n ? "" : "none"; });
    opciones($("#sel-marcas"), CM.LETRAS.slice(0, n).split(""));
    if (CM.LETRAS.slice(0, n).indexOf(datos.ajuste_marcas) < 0) datos.ajuste_marcas = "A";
    $("#sel-marcas").value = datos.ajuste_marcas;
    pintarCheck();
  }

  function pintarCheck() {
    $$("#cont-check .check").forEach(function (div) {
      var est = datos.checklist[div.dataset.ck].estado;
      $$("button", div).forEach(function (b) { b.classList.toggle("on", b.dataset.e === est); });
    });
  }

  // ------------------------------------------------------------ cálculo y resultados
  function f(x, d) { return x === null || x === undefined ? "—" : Number(x).toFixed(d === undefined ? 3 : d); }
  function txt(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; }

  function recalc() {
    res = CM.calcular(datos);
    escribir(K_BORR, { datos: datos, id: idActual });
    $("#o-lpres").value = res.long_presion !== null ? res.long_presion.toFixed(3) : "";
    res.ajustes.forEach(function (a, j) {
      txt("o-max-" + j, f(a.maximo)); txt("o-min-" + j, f(a.minimo)); txt("o-men-" + j, f(a.menor));
      txt("o-int-" + j, f(a.interf)); txt("o-ova-" + j, f(a.oval)); txt("o-ld-" + j, f(a.LD, 2));
      txt("o-fp-" + j, f(a.f_prom, 4)); txt("o-ir-" + j, f(a.interf_real, 4));
      var ch = document.getElementById("est-" + j);
      ch.textContent = a.estado || ""; ch.className = "chip " + (a.estado || "");
    });
    var act = res.activos.length > 0;
    txt("o-pmax", act ? CM.miles(res.psi_max) : "—"); txt("o-pmin", act ? CM.miles(res.psi_min) : "—");
    txt("o-tmax", act ? CM.miles(res.ton_max) + " ton" : ""); txt("o-tmin", act ? CM.miles(res.ton_min) + " ton" : "");
    txt("o-real", res.con_real ? "Estimada con la interferencia real: máx. " + CM.miles(res.psi_max_real) + " / mín. " +
      CM.miles(res.psi_min_real) + " lb/plg² (referencia)." : "Interferencia " + res.i_sel.toFixed(4) + "\"/in · presión de contacto " +
      CM.miles(res.p_contacto) + " lb/plg². La mínima se calcula con " + res.i_min.toFixed(4) + "\"/in.");
    var c = res.consulta, b = $("#o-cres");
    b.textContent = c.resultado || (act ? "Capture faltan y presión leída" : "Capture los ajustes");
    b.className = "banner-res " + (c.resultado || "").replace(/ /g, "_");
    txt("o-cesp", c.avance !== null ? "Avance " + (c.avance * 100).toFixed(0) + " % del último escalón · esperada " +
      CM.miles(c.psi_min) + " a " + CM.miles(c.psi_max) + " lb/plg²" : "");
    res.marcas.forEach(function (mk, m) {
      txt("mk-f-" + m, mk.faltan !== null ? CM.fmtG(Number(mk.faltan.toFixed(3))) + '"' : "");
      txt("mk-mn-" + m, act ? CM.miles(mk.psi_min) : ""); txt("mk-mx-" + m, act ? CM.miles(mk.psi_max) : "");
      var r = document.getElementById("mk-r-" + m);
      r.textContent = mk.resultado ? mk.resultado.replace(" DEL MÁXIMO", "").replace(" DEL MÍNIMO", "") : "";
      r.className = "mini r-" + (mk.resultado || "").split(" ")[0];
    });
    pintarEsfuerzo();
    $("#o-avisos").innerHTML = res.avisos.map(function (x) { return '<li class="' + x[0] + '">' + CM.esc(x[1]) + "</li>"; }).join("");
    if ($("#v-presion").classList.contains("activa")) pintarGrafica();
  }

  function pintarEsfuerzo() {
    var es = res.esfuerzo, el = $("#o-esf");
    if (!es.Do) { el.innerHTML = '<p class="mini">Capture el Ø exterior del casco en Datos para calcularlo.</p>'; return; }
    var filas = res.activos.map(function (a) {
      var L = a.lame, R = a.lame_real, B = R || L;
      return "<tr><td><b>" + a.letra + "</b></td><td>" + (L ? CM.miles(L.sig_barreno) + " (" + (L.uso * 100).toFixed(0) + "%)" : "—") +
        "</td><td>" + (R ? CM.miles(R.sig_barreno) + " (" + (R.uso * 100).toFixed(0) + "%)" : "—") + "</td><td>" +
        (B ? CM.miles(B.sig_kt) + " (" + (B.uso_kt * 100).toFixed(0) + "%)" : "—") + "</td></tr>";
    }).join("");
    el.innerHTML = '<table class="esf"><tr><th>Ajuste</th><th>σt diseño</th><th>σt real</th><th>× Kt drenes</th></tr>' + filas +
      '</table><p class="mini">lb/plg² y % de la resistencia de la camisa (' + CM.miles(es.su) + "). Ø exterior " + CM.fraccion(es.Do) + ".</p>";
  }

  function pintarGrafica() {
    var el = $("#o-graf");
    if (!res || !el.offsetWidth) return;
    var W = Math.max(520, Math.min(900, el.offsetWidth * 1.5));
    el.innerHTML = CM.aSvg(CM.graficaPresiones(res, null, Math.round(W), Math.round(W * 0.62)));
  }

  function verGraficaGrande() {
    var svg = CM.aSvg(CM.graficaPresiones(res, null, 900, 460));
    abrirVisor("<!DOCTYPE html><html><head><meta name='viewport' content='width=device-width, initial-scale=1'><style>body{margin:0}svg{width:100%;height:auto}</style></head><body>" + svg + "</body></html>", false);
  }

  // ------------------------------------------------------------ acciones
  function nuevaDatos() {
    var d = CM.datosVacios();
    d.supervisor_captura = nombre();
    return d;
  }

  function confirmar(titulo, texto, si) {
    txt("conf-tit", titulo); txt("conf-txt", texto);
    $("#conf-ok").onclick = function () { cerrarModal("m-conf"); si(); };
    $("#m-conf").classList.add("on");
  }
  function cerrarModal(id) { $("#" + id).classList.remove("on"); }

  function cargar(d, id) {
    datos = completar(d);
    if (!datos.supervisor_captura) datos.supervisor_captura = nombre();
    idActual = id || null;
    pintarForm(); recalc();
  }

  function nueva() {
    confirmar("Nueva captura", "¿Iniciar una captura nueva? Lo que no haya guardado se perderá.", function () {
      cargar(nuevaDatos(), null); ir("datos"); aviso("Captura nueva");
    });
  }

  function idNuevo() {
    var d = new Date(), p = function (n, l) { return ("000" + n).slice(-(l || 2)); };
    return "T" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) +
      "-" + Math.random().toString(16).slice(2, 8);
  }
  function sello() {
    var d = new Date(), p = function (n) { return ("0" + n).slice(-2); };
    return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function guardar() {
    recalc();
    if (!res.activos.length) { aviso("Capture primero los ajustes (longitud y medidas del casco)."); ir("ajustes"); return; }
    var regs = registros();
    var reg = { id: idActual || idNuevo(), guardado: sello(), origen: "Teléfono",
      resumen: CM.resumenHistorial(datos, res), datos: JSON.parse(JSON.stringify(datos)) };
    var i = regs.findIndex(function (r) { return r.id === reg.id; });
    if (i >= 0) regs[i] = reg; else regs.push(reg);
    if (escribir(K_REG, regs)) { idActual = reg.id; escribir(K_BORR, { datos: datos, id: idActual }); aviso(i >= 0 ? "Captura actualizada" : "Captura guardada"); }
  }

  function pintarGuardados() {
    var regs = registros().slice().reverse(), el = $("#cont-guardados");
    if (!regs.length) { el.innerHTML = '<div class="vacio">Aún no hay capturas guardadas.</div>'; return; }
    el.innerHTML = regs.map(function (r) {
      var s = r.resumen || {};
      return '<div class="guardado"><div class="t">Camisa ' + CM.esc(s.camisa || "—") + " · O.T. " + CM.esc(s.ot || "—") + "</div>" +
        '<div class="s">' + CM.esc(s.tipo || "") + " · " + CM.esc(s.fecha || "") + " · Flecha: " + CM.esc(s.estado_flecha || "") +
        (s.resultado_ensamble ? " · " + CM.esc(s.resultado_ensamble) : "") + "<br>Guardado " + CM.esc(r.guardado || "") + "</div>" +
        '<div class="b"><button data-abrir="' + r.id + '">Abrir</button><button data-rep="' + r.id + '">Reporte</button>' +
        '<button class="peligro" data-borrar="' + r.id + '">Borrar</button></div></div>';
    }).join("");
    $$("[data-abrir]", el).forEach(function (b) { b.onclick = function () { var r = buscar(b.dataset.abrir); if (r) { cargar(r.datos, r.id); ir("datos"); aviso("Captura abierta"); } }; });
    $$("[data-rep]", el).forEach(function (b) { b.onclick = function () { var r = buscar(b.dataset.rep); if (r) { cargar(r.datos, r.id); verReporte(); } }; });
    $$("[data-borrar]", el).forEach(function (b) {
      b.onclick = function () {
        confirmar("Borrar captura", "¿Borrar esta captura del teléfono? Si ya la exportó a la PC, allá se conserva.", function () {
          escribir(K_REG, registros().filter(function (r) { return r.id !== b.dataset.borrar; }));
          if (idActual === b.dataset.borrar) idActual = null;
          pintarGuardados();
        });
      };
    });
  }
  function buscar(id) { return registros().filter(function (r) { return r.id === id; })[0]; }

  // ------------------------------------------------------------ compartir archivos
  function nombreArchivo(base, ext) { return (base || "archivo").replace(/[^\w\-]+/g, "_") + ext; }

  function compartirArchivo(contenido, nombreArch, tipo, titulo, texto) {
    var file;
    try { file = new File([contenido], nombreArch, { type: tipo }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: titulo, text: texto }).catch(function (e) {
        if (e && e.name !== "AbortError") descargar(contenido, nombreArch, tipo);
      });
    }
    descargar(contenido, nombreArch, tipo);
    return Promise.resolve();
  }

  function descargar(contenido, nombreArch, tipo) {
    var url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    var a = document.createElement("a"); a.href = url; a.download = nombreArch;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    aviso("Archivo descargado: " + nombreArch);
  }

  function exportar() {
    var regs = registros();
    if (!regs.length) { aviso("No hay capturas guardadas para exportar."); return; }
    var d = new Date(), p = function (n) { return ("0" + n).slice(-2); };
    var marca = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes());
    var cont = JSON.stringify({ programa: "Ensamble de Mazas 3M", origen: "telefono", version: CM.VERSION,
      exportado: sello(), supervisor: nombre(), registros: regs }, null, 1);
    compartirArchivo(cont, nombreArchivo("EnsambleMazas_" + (nombre() || "telefono") + "_" + marca, ".json"),
      "application/json", "Capturas de ensamble", regs.length + " capturas de ensamble para el programa de PC.");
  }

  // ------------------------------------------------------------ reporte
  var repHtml = "";
  function abrirVisor(html, esReporte) {
    $("#frm-rep").srcdoc = html;
    $$("#visor .barra button").forEach(function (b, i) { b.style.display = esReporte || i === 3 ? "" : "none"; });
    $("#visor").classList.add("on");
  }
  function verReporte() {
    recalc();
    if (!res.activos.length) { aviso("Capture primero los ajustes."); ir("ajustes"); return; }
    repHtml = CM.reporteHtml(datos, res, null, window.LOGO_BANNER);
    abrirVisor(repHtml, true);
  }
  function cerrarReporte() { $("#visor").classList.remove("on"); }

  function textoResumen() {
    var s = CM.resumenHistorial(datos, res);
    return "Reporte de ensamble de maza\n" +
      "Camisa " + (s.camisa || "—") + " · Flecha " + (s.flecha || "—") + " · O.T. " + (s.ot || "—") + "\n" +
      (s.tipo ? s.tipo + "\n" : "") +
      "Interferencia " + s.interferencia + "\"/in\n" +
      "Presión final esperada: " + CM.miles(res.psi_min) + " a " + CM.miles(res.psi_max) + " lb/plg²\n" +
      (s.lectura_final ? "Lectura final: " + CM.miles(s.lectura_final) + " lb/plg² (lectura/esperada " + s.relacion_final + ")\n" : "") +
      "Flecha: " + s.estado_flecha + "\n" +
      (s.resultado_ensamble ? "Resultado: " + s.resultado_ensamble + "\n" : "") +
      (s.fecha_ensamble ? "Fecha de ensamble: " + s.fecha_ensamble + "\n" : "") +
      "Capturó: " + (s.supervisor_captura || "—") + (s.supervisor_ensamble ? " · Ensambló: " + s.supervisor_ensamble : "");
  }

  function compartirReporte() {
    compartirArchivo(repHtml, nombreArchivo("Reporte_" + (datos.camisa || "maza"), ".html"), "text/html",
      "Reporte de ensamble " + (datos.camisa || ""), textoResumen());
  }
  function imprimirReporte() {
    var w = $("#frm-rep").contentWindow;
    try { w.focus(); w.print(); } catch (e) { aviso("Use el menú del navegador → Compartir → Imprimir."); }
  }
  function resumenWhatsApp() { window.open("https://wa.me/?text=" + encodeURIComponent(textoResumen()), "_blank"); }

  // ------------------------------------------------------------ nombre
  function pedirNombre(cancelable) {
    $("#in-nombre").value = nombre() || leer(K_NOM, "");
    $("#b-nombre-cancel").style.display = cancelable ? "" : "none";
    $("#m-nombre").classList.add("on");
    setTimeout(function () { $("#in-nombre").focus(); }, 100);
  }
  function guardarNombre() {
    var n = $("#in-nombre").value.trim();
    if (!n) { aviso("Capture su nombre completo."); return; }
    escribir(K_NOM + "_" + usuario, n);
    txt("usr", n);
    if (datos && (!datos.supervisor_captura || !idActual)) { datos.supervisor_captura = n; pintarForm(); recalc(); }
    cerrarModal("m-nombre");
  }

  function acerca() { $("#m-acerca").classList.add("on"); }

  function todoSi() { CM.CHECKLIST.forEach(function (c) { datos.checklist[c[0]].estado = "Sí"; }); pintarCheck(); recalc(); }

  // ------------------------------------------------------------ acceso
  function huella(texto) {
    if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error("Este navegador no permite verificar la contraseña."));
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }

  var fallos = 0, bloqueoHasta = 0;
  function entrarClick() {
    var u = $("#lg-usuario").value.trim().toLowerCase(), pw = $("#lg-clave").value, msg = $("#lg-msg");
    if (Date.now() < bloqueoHasta) { msg.textContent = "Demasiados intentos. Espere unos segundos."; return; }
    var reg = USUARIOS[u];
    huella((reg ? reg.sal : "x") + pw).then(function (h) {
      if (reg && h === reg.hash) {
        fallos = 0;
        try { sessionStorage.setItem(K_SES, u); } catch (e) {}
        $("#lg-clave").value = "";
        entrar(u);
      } else {
        fallos++;
        if (fallos >= 5) { bloqueoHasta = Date.now() + 30000; fallos = 0; msg.textContent = "Usuario o contraseña incorrectos. Espere 30 segundos."; }
        else msg.textContent = "Usuario o contraseña incorrectos.";
        $("#lg-clave").value = ""; $("#lg-clave").focus();
      }
    }).catch(function (e) { msg.textContent = e.message; });
  }

  function entrar(u) {
    usuario = u;
    $("#login").classList.remove("on");
    var b = leer(K_BORR, null);
    if (b && b.datos) cargar(b.datos, b.id); else cargar(nuevaDatos(), null);
    txt("usr", nombre() || u);
    if (!nombre()) pedirNombre(false);
  }

  function cerrarSesion() {
    confirmar("Cerrar sesión", "¿Salir de la app? Para volver a entrar se pedirá usuario y contraseña.", function () {
      try { sessionStorage.removeItem(K_SES); } catch (e) {}
      location.reload();
    });
  }

  // ------------------------------------------------------------ inicio
  function iniciar() {
    construir();
    $("#lg-logo").src = window.LOGO_LETRAS;
    $("#lg-entrar").onclick = entrarClick;
    $("#lg-clave").addEventListener("keydown", function (e) { if (e.key === "Enter") entrarClick(); });
    $("#lg-usuario").addEventListener("keydown", function (e) { if (e.key === "Enter") $("#lg-clave").focus(); });
    var ses = null;
    try { ses = sessionStorage.getItem(K_SES); } catch (e) {}
    if (ses && USUARIOS[ses]) entrar(ses);
    else { $("#login").classList.add("on"); setTimeout(function () { $("#lg-usuario").focus(); }, 150); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  window.App = { nueva: nueva, guardar: guardar, verReporte: verReporte, cerrarReporte: cerrarReporte, compartirReporte: compartirReporte,
    imprimirReporte: imprimirReporte, resumenWhatsApp: resumenWhatsApp, exportar: exportar, pedirNombre: pedirNombre,
    guardarNombre: guardarNombre, cerrarModal: cerrarModal, todoSi: todoSi, acerca: acerca, cerrarSesion: cerrarSesion, _estado: function () { return { datos: datos, res: res, id: idActual }; } };
  document.addEventListener("DOMContentLoaded", iniciar);
})();
