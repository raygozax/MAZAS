/*
 * Ensamble de Mazas 3M — cálculo de ajustes y presiones de ensamble en frío (I-MA-08).
 * Versión JavaScript equivalente a calculo_maza.py del programa de PC.
 */
(function (global) {
  "use strict";

  var VERSION = "1.2-movil";
  var LETRAS = "ABCD";
  var NOMBRES_MARCAS = ["1/4", "1/2", "3/4", "Final"];
  var FRAC_MARCAS = [0.25, 0.5, 0.75, 1.0];

  var NOTA_MATERIAL =
    "IMPORTANTE: este cálculo es válido solo para flecha de acero SAE 1045 forjado " +
    "y camisa de hierro gris 3M (25,000 lb/plg²). Si la flecha es de acero SAE 4140 " +
    "u otro material, no aplica: se tendría que calcular con las características " +
    "de ese acero.";

  var GUIA_PROCEDIMIENTO =
    "Procedimiento I-MA-08: si la presión está dentro del rango, continuar hasta la " +
    "posición final sin detener la prensa (al parar, la camisa puede adherirse a la " +
    "flecha). Si rebasa el máximo antes de terminar, detener y calentar ligeramente la " +
    "camisa (60 a 80 °C) y reanudar sin rebasar los máximos. Si al final no llega al " +
    "mínimo, dejar reposar 24 h y hacer la prueba de desensamble hasta la fuerza mínima.";

  var ETIQUETAS_INTERFERENCIA = { "0.0005": "Procedimiento I-MA-08", "0.0006": "Experiencia de taller" };

  var PARAM_DEFAULT = {
    friccion: 0.135, presion_contacto_ref: 4000.0, interferencia_ref: 0.0005,
    interferencias: [0.0005, 0.0006], interferencia_min_criterio: 0.0005,
    factor_max: 1.2, factor_min: 0.8, factor_practico: 0.9, factor_prensa: 3.248,
    rel_marcas: [1.0, 1.5, 1.85, 2.05], suma_fija: 0.0, redondeo: 0.001,
    tol_sup: 0.0, tol_inf: 0.001, esc_min: 0.9, esc_max: 1.5, dif_escalon: 0.0625,
    dif_escalon_tol: 0.015, dif_longitud_tol: 1.0, capacidad_prensa_ton: 0.0,
    e_hierro: 13.0e6, nu_hierro: 0.26, e_acero: 29.7e6, nu_acero: 0.29,
    su_camisa: 25000.0, kt_drenes: 3.0
  };

  var CHECKLIST = [
    ["material", "Flecha de acero SAE 1045 forjado y camisa de hierro gris 3M"],
    ["medicion_casco", "Casco maquinado y medido en vertical y horizontal en cada ajuste"],
    ["tolerancia_flecha", "Flecha maquinada dentro de tolerancia (+0.000 / -0.001 in)"],
    ["acabado_flecha", "Acabado superficial de la flecha ≤ 60 µin"],
    ["acabado_camisa", "Acabado superficial de la camisa ≤ 150 µin"],
    ["escalones", "Diferencia de 1/16\" entre escalones"],
    ["chaflan", "Chaflán (ahusado) de 1\" al inicio de cada escalón"],
    ["huelgo", "Huelgo de al menos 1/2\" al fondo de cada escalonamiento"],
    ["ranuras", "Dos ranuras de venteo de 1/8\" × 1/32\" a 180°, a todo lo largo"],
    ["limpieza", "Superficies limpias, filos matados; lija solo en zonas oxidadas"],
    ["lubricacion", "Lubricante aplicado en flecha y camisa"],
    ["alineacion", "Centros del eje alineados con los cabezales (calzos y nivel)"],
    ["marcas", "Cuatro marcas equidistantes en el último escalón"],
    ["manometro", "Manómetro de la prensa con lectura estable y tabla de equivalencias"],
    ["carrera", "Carrera de la prensa suficiente para el último escalón"]
  ];
  var ESTADOS_CHECK = ["", "Sí", "No", "N/A"];
  var CALENTAMIENTO = ["", "Sin calentamiento", "Con calentamiento"];
  var RESULTADOS_ENSAMBLE = ["", "Terminado correctamente", "Terminado con prueba de desensamble",
    "Detenido", "Desensamblado", "Falla / fractura"];
  var TIPOS_MAZA = ["Maza Superior", "Maza Superior HiX", "Maza Cañera", "Maza Cañera HiX",
    "Maza Bagacera", "Maza Bagacera HiX", "Cuarta Maza"];

  // ------------------------------------------------------------ utilidades
  function esNum(x) { return typeof x === "number" && isFinite(x); }

  function leerNum(txt) {
    if (txt === null || txt === undefined) return null;
    if (typeof txt === "number") return isFinite(txt) ? txt : null;
    var s = String(txt).trim().replace(/"/g, "").replace(/'/g, "").replace(/,/g, ".");
    if (!s) return null;
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return parseFloat(s);
    var m = s.match(/^(?:(\d+(?:\.\d+)?)\s*[- ]\s*)?(\d+)\s*\/\s*(\d+)$/);
    if (m) {
      var entero = m[1] ? parseFloat(m[1]) : 0;
      var den = parseFloat(m[3]);
      if (den === 0) return null;
      return entero + parseFloat(m[2]) / den;
    }
    return null;
  }

  function redondear(x, dec) { var f = Math.pow(10, dec); return Math.round(x * f) / f; }

  function redondearArriba(x, paso) {
    if (!paso || paso <= 0) return redondear(x, 6);
    x = redondear(x, 6);
    return redondear(Math.ceil(redondear(x / paso, 6)) * paso, 6);
  }

  function miles(x, dec) {
    dec = dec || 0;
    return Number(x).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  function fmt(x, dec, conMiles) {
    if (x === null || x === undefined || x === "") return "";
    if (dec === undefined) dec = 3;
    return conMiles ? miles(x, dec) : Number(x).toFixed(dec);
  }

  function fmtG(x) { return String(Number(Number(x).toPrecision(6))); }

  function gcd(a, b) { while (b) { var t = b; b = a % b; a = t; } return a; }

  function fraccion(x) {
    if (x === null || x === undefined) return "";
    var dens = [16, 32, 64];
    for (var i = 0; i < dens.length; i++) {
      var den = dens[i], n = Math.round(x * den);
      if (Math.abs(x * den - n) < 1e-6) {
        var entero = Math.floor(n / den), resto = n % den;
        if (resto === 0) return entero + '"';
        var g = gcd(resto, den), fr = (resto / g) + "/" + (den / g);
        return entero ? entero + "-" + fr + '"' : fr + '"';
      }
    }
    return x.toFixed(3) + '"';
  }

  function constanteK(p, interf) {
    var pc = p.presion_contacto_ref * (interf / p.interferencia_ref);
    return Math.PI * p.friccion * pc / 2000.0;
  }

  function fraccionCurva(p, avance) {
    var rel = p.rel_marcas, rl = rel[rel.length - 1];
    var pts = [[0, 0], [0.25, rel[0] / rl], [0.5, rel[1] / rl], [0.75, rel[2] / rl], [1, 1]];
    var a = Math.min(Math.max(avance, 0), 1);
    for (var i = 0; i < pts.length - 1; i++) {
      var x0 = pts[i][0], y0 = pts[i][1], x1 = pts[i + 1][0], y1 = pts[i + 1][1];
      if (a <= x1) return y0 + (a - x0) / (x1 - x0) * (y1 - y0);
    }
    return 1.0;
  }

  function hoyTexto() {
    var d = new Date();
    return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear();
  }

  function datosVacios() {
    var chk = {};
    CHECKLIST.forEach(function (c) { chk[c[0]] = { estado: "", obs: "" }; });
    var aj = [];
    for (var i = 0; i < 4; i++) aj.push({ longitud: "", casco: ["", "", "", ""], flecha: ["", "", "", ""] });
    return {
      ot: "", cliente: "", fecha: hoyTexto(), camisa: "", flecha: "", tipo: "",
      long_camisa: "", medida_flecha: "", diam_ext_casco: "", long_total_flecha: "",
      interferencia: "0.0005", n_ajustes: 4, ajuste_marcas: "A",
      faltan: "", presion_leida: "", lecturas: ["", "", "", ""], ajustes: aj, checklist: chk,
      reviso: "", calentamiento: "", resultado_ensamble: "", observaciones: "",
      supervisor_captura: "", supervisor_ensamble: "", fecha_ensamble: hoyTexto()
    };
  }

  function lame(p, d, Do, delta) {
    if (!(d && Do && Do > d && delta !== null && delta !== undefined && delta > 0)) return null;
    var C = (Do * Do + d * d) / (Do * Do - d * d);
    var flex = (C + p.nu_hierro) / p.e_hierro + (1 - p.nu_acero) / p.e_acero;
    var pc = delta / (d * flex);
    return { p: pc, sig_barreno: pc * C, sig_ext: pc * 2 * d * d / (Do * Do - d * d) };
  }

  function suma(arr) { return arr.reduce(function (s, v) { return s + v; }, 0); }

  // ------------------------------------------------------------ cálculo
  function calcular(datos, p) {
    p = p || PARAM_DEFAULT;
    var i_sel = leerNum(datos.interferencia) || p.interferencia_ref;
    var i_min = p.interferencia_min_criterio;
    var k_sel = constanteK(p, i_sel), k_min = constanteK(p, i_min);
    var c_max = p.factor_max * p.factor_practico, c_min = p.factor_min * p.factor_practico;
    var n = parseInt(datos.n_ajustes, 10);
    if (isNaN(n)) n = 4;
    n = Math.min(Math.max(n, 1), 4);

    var ajustes = [];
    for (var j = 0; j < n; j++) {
      var a = datos.ajustes[j] || {};
      var L = leerNum(a.longitud);
      var casco = (a.casco || []).map(leerNum).filter(esNum);
      var flecha = (a.flecha || []).map(leerNum).filter(esNum);
      var r = { letra: LETRAS[j], L: L, casco: casco, flecha: flecha, activo: false,
        menor: null, prom: null, oval: null, interf: null, nominal: null, maximo: null, minimo: null,
        f_prom: null, f_max: null, f_min: null, estado: null, interf_real: null, interf_real_max: null,
        rel_real: null, d: null, LD: null, ton_max: 0, ton_min: 0, ton_max_real: null, ton_min_real: null };
      if (casco.length) {
        r.menor = Math.min.apply(null, casco);
        r.prom = suma(casco) / casco.length;
        r.oval = Math.max.apply(null, casco) - r.menor;
        r.interf = redondearArriba(r.menor * i_sel + p.suma_fija, p.redondeo);
        r.nominal = redondear(r.menor + r.interf, 6);
        r.maximo = r.nominal + p.tol_sup;
        r.minimo = r.nominal - p.tol_inf;
      }
      if (flecha.length) {
        r.f_prom = suma(flecha) / flecha.length;
        r.f_max = Math.max.apply(null, flecha);
        r.f_min = Math.min.apply(null, flecha);
      }
      if (casco.length && flecha.length) {
        if (redondear(r.f_max, 4) > redondear(r.maximo, 4)) r.estado = "ARRIBA";
        else if (redondear(r.f_min, 4) < redondear(r.minimo, 4)) r.estado = "ABAJO";
        else r.estado = "DENTRO";
        r.interf_real = r.f_prom - r.menor;
        r.interf_real_max = r.f_max - r.menor;
        if (r.interf) r.rel_real = r.interf_real / r.interf;
      }
      if (casco.length) r.d = flecha.length ? r.f_prom : r.nominal;
      if (L && casco.length) {
        r.activo = true;
        r.LD = L / r.d;
        r.ton_max = k_sel * c_max * r.d * L;
        r.ton_min = k_min * c_min * r.d * L;
        if (r.interf_real !== null) {
          var k_r = constanteK(p, Math.max(r.interf_real, 0) / r.menor);
          r.ton_max_real = k_r * c_max * r.d * L;
          r.ton_min_real = k_r * c_min * r.d * L;
        }
      }
      ajustes.push(r);
    }

    var Do = leerNum(datos.diam_ext_casco);
    var su = p.su_camisa || 1.0, kt = p.kt_drenes;
    ajustes.forEach(function (r) {
      r.lame = r.menor ? lame(p, r.menor, Do, r.interf) : null;
      r.lame_real = r.menor ? lame(p, r.menor, Do, r.interf_real) : null;
      ["lame", "lame_real"].forEach(function (cl) {
        if (r[cl]) {
          r[cl].uso = r[cl].sig_barreno / su;
          r[cl].sig_kt = r[cl].sig_barreno * kt;
          r[cl].uso_kt = r[cl].sig_kt / su;
        }
      });
    });

    var activos = ajustes.filter(function (x) { return x.activo; });
    var ton_max = suma(activos.map(function (x) { return x.ton_max; }));
    var ton_min = suma(activos.map(function (x) { return x.ton_min; }));
    var fp = p.factor_prensa;
    var suma_L = suma(activos.map(function (x) { return x.L; }));
    var diam_pond = suma_L ? suma(activos.map(function (x) { return x.d * x.L; })) / suma_L : null;
    var con_real = activos.length > 0 && activos.every(function (x) { return x.ton_max_real !== null; });
    var ton_max_real = con_real ? suma(activos.map(function (x) { return x.ton_max_real; })) : null;
    var ton_min_real = con_real ? suma(activos.map(function (x) { return x.ton_min_real; })) : null;

    var long_camisa = leerNum(datos.long_camisa), medida_flecha = leerNum(datos.medida_flecha);
    var long_presion = (long_camisa && medida_flecha) ? (medida_flecha - long_camisa) / 2 : null;

    var letra_m = String(datos.ajuste_marcas || "A");
    var idx_m = LETRAS.slice(0, n).indexOf(letra_m);
    if (idx_m < 0) idx_m = 0;
    if (idx_m >= ajustes.length || !ajustes[idx_m].activo) idx_m = activos.length ? ajustes.indexOf(activos[0]) : null;
    var L_last = idx_m !== null ? ajustes[idx_m].L : null;

    var rel = p.rel_marcas, lecturas = datos.lecturas || ["", "", "", ""];
    var marcas = [];
    for (var m = 0; m < 4; m++) {
      var q = rel[m] / rel[rel.length - 1];
      var lect = m < lecturas.length ? leerNum(lecturas[m]) : null;
      var mk = { nombre: NOMBRES_MARCAS[m], frac: FRAC_MARCAS[m],
        faltan: L_last ? L_last * (1 - FRAC_MARCAS[m]) : null,
        ton_min: ton_min * q, ton_max: ton_max * q, psi_min: ton_min * q * fp, psi_max: ton_max * q * fp,
        psi_max_real: con_real ? ton_max_real * q * fp : null, lectura: lect, resultado: "" };
      if (lect !== null && activos.length) {
        if (lect > mk.psi_max) mk.resultado = "ARRIBA DEL MÁXIMO";
        else if (lect < mk.psi_min) mk.resultado = "ABAJO DEL MÍNIMO";
        else mk.resultado = "DENTRO";
      }
      marcas.push(mk);
    }

    var faltan = leerNum(datos.faltan), leida = leerNum(datos.presion_leida);
    var consulta = { faltan: faltan, leida: leida, avance: null, psi_min: null, psi_max: null, resultado: "" };
    if (faltan !== null && L_last && activos.length) {
      if (faltan > L_last) consulta.resultado = "ANTES DEL ÚLTIMO ESCALÓN";
      else {
        var av = 1 - faltan / L_last, fr = fraccionCurva(p, av);
        consulta.avance = av; consulta.psi_min = ton_min * fp * fr; consulta.psi_max = ton_max * fp * fr;
        if (leida !== null) {
          if (leida > consulta.psi_max) consulta.resultado = "ARRIBA DEL MÁXIMO";
          else if (leida < consulta.psi_min) consulta.resultado = "ABAJO DEL MÍNIMO";
          else consulta.resultado = "DENTRO";
        }
      }
    }

    var res = {
      i_sel: i_sel, i_min: i_min,
      p_contacto: p.presion_contacto_ref * i_sel / p.interferencia_ref,
      p_contacto_min: p.presion_contacto_ref * i_min / p.interferencia_ref,
      ajustes: ajustes, activos: activos, ton_max: ton_max, ton_min: ton_min,
      psi_max: ton_max * fp, psi_min: ton_min * fp, con_real: con_real,
      ton_max_real: ton_max_real, ton_min_real: ton_min_real,
      psi_max_real: con_real ? ton_max_real * fp : null, psi_min_real: con_real ? ton_min_real * fp : null,
      suma_L: suma_L, diam_pond: diam_pond, long_camisa: long_camisa, medida_flecha: medida_flecha,
      long_presion: long_presion, diam_ext_casco: Do, long_total_flecha: leerNum(datos.long_total_flecha),
      idx_marcas: idx_m, L_last: L_last, marcas: marcas, consulta: consulta
    };
    var con_l = activos.filter(function (x) { return x.lame; });
    var con_lr = activos.filter(function (x) { return x.lame_real; });
    function maxPor(arr, cl) {
      return arr.length ? arr.reduce(function (b, x) { return x[cl].sig_barreno > b[cl].sig_barreno ? x : b; }) : null;
    }
    res.esfuerzo = { Do: Do, su: p.su_camisa, kt: kt, max: maxPor(con_l, "lame"), max_real: maxPor(con_lr, "lame_real") };
    var ton_centro = suma(activos.map(function (x) { return k_sel * p.factor_practico * x.d * x.L; }));
    res.psi_centro = ton_centro * fp;
    var lf = marcas[3].lectura;
    res.lectura_final = lf;
    res.relacion_final = (lf && res.psi_centro) ? lf / res.psi_centro : null;
    res.checklist = datos.checklist || {};
    res.avisos = revisar(res, p);
    return res;
  }

  function revisar(res, p) {
    var av = [], act = res.activos;
    if (!act.length) { av.push(["info", "Capture la longitud y las medidas del casco de cada ajuste."]); return av; }
    res.ajustes.forEach(function (a) {
      if (!a.activo && (a.L || a.casco.length))
        av.push(["aviso", "Ajuste " + a.letra + ": falta la longitud o las medidas del casco; no entra en el cálculo."]);
    });
    var lc = res.long_camisa;
    if (lc) {
      var dif = res.suma_L - lc;
      if (Math.abs(dif) > p.dif_longitud_tol)
        av.push(["aviso", "La suma de los ajustes (" + res.suma_L.toFixed(3) + " in) difiere " +
          (dif >= 0 ? "+" : "") + dif.toFixed(3) + " in de la longitud de la camisa (" + lc.toFixed(3) + " in)."]);
    }
    act.forEach(function (a) {
      if (!(p.esc_min <= a.LD && a.LD <= p.esc_max))
        av.push(["info", "Ajuste " + a.letra + ": longitud de " + a.LD.toFixed(2) + " veces el diámetro; " +
          "el procedimiento recomienda de " + p.esc_min + " a " + p.esc_max + " (sección 3.1)."]);
    });
    for (var i = 0; i < act.length - 1; i++) {
      var a = act[i], b = act[i + 1], d = a.menor - b.menor;
      if (d <= 0) av.push(["aviso", "El ajuste " + b.letra + " no es menor que el " + a.letra + " (" +
        b.menor.toFixed(3) + " contra " + a.menor.toFixed(3) + " in)."]);
      else if (Math.abs(d - p.dif_escalon) > p.dif_escalon_tol)
        av.push(["info", "Diferencia entre ajustes " + a.letra + " y " + b.letra + ": " + d.toFixed(3) +
          " in; el procedimiento indica " + p.dif_escalon.toFixed(4) + " in (1/16\")."]);
    }
    act.forEach(function (a) {
      if (a.estado === "ARRIBA")
        av.push(["error", "Ajuste " + a.letra + ": flecha ARRIBA de la tolerancia (máx. medido " + a.f_max.toFixed(3) +
          ", permitido " + a.maximo.toFixed(3) + " in). Interferencia real " + a.interf_real.toFixed(4) + " in = " +
          a.rel_real.toFixed(2) + " veces la de diseño."]);
      else if (a.estado === "ABAJO")
        av.push(["error", "Ajuste " + a.letra + ": flecha ABAJO de la tolerancia (mín. medido " + a.f_min.toFixed(3) +
          ", permitido " + a.minimo.toFixed(3) + " in)."]);
    });
    if (res.con_real && res.psi_max_real > res.psi_max * 1.0005)
      av.push(["aviso", "Con la interferencia real, la presión final estimada sube a " + miles(res.psi_max_real) +
        " lb/plg², arriba del máximo de diseño (" + miles(res.psi_max) + ")."]);
    var cap = p.capacidad_prensa_ton || 0;
    if (cap > 0) {
      if (res.ton_max > cap) av.push(["error", "La fuerza máxima esperada (" + miles(res.ton_max) +
        " ton) rebasa la capacidad de la prensa (" + miles(cap) + " ton)."]);
      if (res.con_real && res.ton_max_real > cap) av.push(["aviso", "Con la interferencia real, la fuerza estimada (" +
        miles(res.ton_max_real) + " ton) rebasa la capacidad de la prensa."]);
    }
    var es = res.esfuerzo || {};
    if (act.length && !es.Do) av.push(["info", "Capture el Ø exterior del casco para calcular el esfuerzo tangencial."]);
    else if (es.Do) {
      [["de diseño", "lame", es.max], ["real", "lame_real", es.max_real]].forEach(function (t) {
        var a = t[2]; if (!a) return;
        var L = a[t[1]];
        if (L.sig_barreno >= es.su)
          av.push(["error", "Esfuerzo tangencial " + t[0] + " en el barreno del ajuste " + a.letra + ": " +
            miles(L.sig_barreno) + " lb/plg², igual o mayor que la resistencia de la camisa (" + miles(es.su) + ")."]);
        else if (L.uso_kt >= 0.8)
          av.push(["aviso", "Esfuerzo tangencial " + t[0] + ", ajuste " + a.letra + ": " + miles(L.sig_barreno) +
            " lb/plg² (" + (L.uso * 100).toFixed(0) + " % de la resistencia); con concentración en drenes (Kt = " +
            fmtG(es.kt) + ") llega a " + miles(L.sig_kt) + " (" + (L.uso_kt * 100).toFixed(0) + " %, aviso desde 80 %)."]);
      });
    }
    var chk = res.checklist || {};
    CHECKLIST.forEach(function (c) {
      if ((chk[c[0]] || {}).estado === "No") av.push(["aviso", "Lista de verificación: NO cumple — " + c[1] + "."]);
    });
    if (!av.some(function (x) { return x[0] === "error" || x[0] === "aviso"; }))
      av.push(["ok", "Sin observaciones en los datos capturados."]);
    return av;
  }

  // ------------------------------------------------------------ historial / exportación
  function resumenHistorial(datos, res) {
    var est = res.activos.filter(function (a) { return a.estado; }).map(function (a) { return a.estado; });
    var estado;
    if (!est.length) estado = "sin medir";
    else if (est.every(function (e) { return e === "DENTRO"; })) estado = "DENTRO";
    else estado = res.activos.filter(function (a) { return a.estado && a.estado !== "DENTRO"; })
      .map(function (a) { return a.letra + " " + a.estado; }).join(", ");
    var es = res.esfuerzo || {}, m = es.max, mr = es.max_real, chk = datos.checklist || {};
    var no = 0; Object.keys(chk).forEach(function (k) { if ((chk[k] || {}).estado === "No") no++; });
    return {
      fecha: datos.fecha || "", ot: datos.ot || "", cliente: datos.cliente || "", camisa: datos.camisa || "",
      flecha: datos.flecha || "", tipo: datos.tipo || "", interferencia: res.i_sel.toFixed(4),
      n_ajustes: res.activos.length, diam_ext_casco: fmt(es.Do, 3), long_camisa: fmt(res.long_camisa, 3),
      diam_pond: fmt(res.diam_pond, 4), estado_flecha: estado,
      psi_min: res.activos.length ? Math.round(res.psi_min) : "",
      psi_max: res.activos.length ? Math.round(res.psi_max) : "",
      psi_max_real: res.con_real ? Math.round(res.psi_max_real) : "",
      lectura_final: res.lectura_final ? Math.round(res.lectura_final) : "",
      relacion_final: fmt(res.relacion_final, 2),
      sig_max: m ? Math.round(m.lame.sig_barreno) : "", sig_max_real: mr ? Math.round(mr.lame_real.sig_barreno) : "",
      calentamiento: datos.calentamiento || "", resultado_ensamble: datos.resultado_ensamble || "",
      checklist_no: no, reviso: datos.reviso || "", observaciones: datos.observaciones || "",
      fecha_ensamble: datos.fecha_ensamble || "", supervisor_captura: datos.supervisor_captura || "",
      supervisor_ensamble: datos.supervisor_ensamble || "", origen: "Teléfono"
    };
  }

  // ------------------------------------------------------------ dibujo
  function Dibujo(W, H) { this.W = W; this.H = H; this.items = []; }
  Dibujo.prototype.linea = function (x1, y1, x2, y2, color, ancho, guion, flecha) {
    color = color || "#000000"; ancho = ancho || 1;
    this.items.push(["line", [x1, y1, x2, y2], { color: color, ancho: ancho, guion: guion || null }]);
    if (flecha === "fin" || flecha === "ambas") this._cabeza(x1, y1, x2, y2, color);
    if (flecha === "inicio" || flecha === "ambas") this._cabeza(x2, y2, x1, y1, color);
  };
  Dibujo.prototype._cabeza = function (x1, y1, x2, y2, color) {
    var tam = 8, ang = Math.atan2(y2 - y1, x2 - x1), a1 = ang + 155 * Math.PI / 180, a2 = ang - 155 * Math.PI / 180;
    this.poli([[x2, y2], [x2 + tam * Math.cos(a1), y2 + tam * Math.sin(a1)], [x2 + tam * Math.cos(a2), y2 + tam * Math.sin(a2)]], color, color);
  };
  Dibujo.prototype.rect = function (x1, y1, x2, y2, relleno, borde, ancho) {
    this.items.push(["rect", [x1, y1, x2, y2], { relleno: relleno || "", borde: borde === undefined ? "#000000" : borde, ancho: ancho || 1 }]);
  };
  Dibujo.prototype.poli = function (pts, relleno, borde, ancho) {
    this.items.push(["poly", pts, { relleno: relleno || "", borde: borde === undefined ? "#000000" : borde, ancho: ancho || 1 }]);
  };
  Dibujo.prototype.circulo = function (x, y, r, relleno, borde, ancho) {
    this.items.push(["oval", [x - r, y - r, x + r, y + r], { relleno: relleno || "", borde: borde === undefined ? "#000000" : borde, ancho: ancho || 1 }]);
  };
  Dibujo.prototype.texto = function (x, y, t, tam, color, ancla, negrita) {
    this.items.push(["text", [x, y], { texto: String(t), tam: tam || 12, color: color || "#000000", ancla: ancla || "center", negrita: !!negrita }]);
  };
  Dibujo.prototype.rayado = function (x1, y1, x2, y2, paso, color) {
    paso = paso || 9; color = color || "#9a9a9a";
    if (x2 <= x1 || y2 <= y1) return;
    var s = x1 + y1 + paso;
    while (s < x2 + y2) {
      var xa = Math.max(x1, s - y2), xb = Math.min(x2, s - y1);
      if (xa < xb) this.linea(xa, s - xa, xb, s - xb, color, 1);
      s += paso;
    }
  };

  var COLOR_ESTADO = { DENTRO: "#2e9d4f", ARRIBA: "#d64545", ABAJO: "#e08a1e", "null": "#4f7cac" };
  var TINTE_ESTADO = { DENTRO: "#c9ebd2", ARRIBA: "#f6c9c9", ABAJO: "#f8dfb8", "null": "#cddbeb" };
  var COLOR_RESULTADO = { "DENTRO": "#2e9d4f", "ARRIBA DEL MÁXIMO": "#d64545", "ABAJO DEL MÍNIMO": "#e08a1e",
    "ANTES DEL ÚLTIMO ESCALÓN": "#666666", "": "#000000" };

  function diagramaCorte(res, datos, W, H) {
    W = W || 1100; H = H || 620;
    var D = new Dibujo(W, H);
    D.texto(W / 2, 16, "Corte longitudinal del conjunto camisa – flecha (esquema)", 15, null, "center", true);
    var act = res.activos;
    if (!act.length) {
      D.texto(W / 2, H / 2, "Capture las longitudes y las medidas del casco para ver el diagrama.", 14, "#666666");
      return D;
    }
    var Lc = suma(act.map(function (a) { return a.L; }));
    var ext = res.long_presion ? res.long_presion : 0.3 * Lc;
    var ext_d = Math.min(Math.max(ext, 0.12 * Lc), 0.32 * Lc);
    var mx_l = 130, mx_r = 95, sx = (W - mx_l - mx_r) / (Lc + 2 * ext_d);
    var x_sh0 = mx_l, x_cam0 = mx_l + ext_d * sx, x_cam1 = x_cam0 + Lc * sx, x_sh1 = x_cam1 + ext_d * sx;
    var top = 62, area_h = Math.max(H - top - 240, 150), y0 = top + area_h / 2, Ro = area_h / 2 * 0.96;
    var dmax = Math.max.apply(null, act.map(function (a) { return a.menor; }));
    var Do = leerNum(datos.diam_ext_casco) || dmax * 1.8;
    var rb = Ro * Math.min(Math.max(dmax / Do, 0.35), 0.8), paso = Math.max(6, Ro * 0.06);
    var orden = act.slice().sort(function (a, b) { return b.menor - a.menor; });
    var segs = [], x = x_cam0;
    act.forEach(function (a) { var xb = x + a.L * sx; segs.push([a, x, xb, rb - orden.indexOf(a) * paso]); x = xb; });
    var r_mun = rb * 0.72;
    D.rect(x_sh0, y0 - r_mun, x_cam0, y0 + r_mun, "#dfe6ee", "#55616e");
    D.rect(x_cam1, y0 - r_mun, x_sh1, y0 + r_mun, "#dfe6ee", "#55616e");
    segs.forEach(function (s) {
      [[y0 - Ro, y0 - s[3]], [y0 + s[3], y0 + Ro]].forEach(function (yy) {
        D.rect(s[1], yy[0], s[2], yy[1], "#e4e4e4", "");
        D.rayado(s[1], yy[0], s[2], yy[1], 10, "#a8a8a8");
      });
    });
    segs.forEach(function (s) { D.rect(s[1], y0 - s[3], s[2], y0 + s[3], TINTE_ESTADO[s[0].estado], COLOR_ESTADO[s[0].estado], 2); });
    D.rect(x_cam0, y0 - Ro, x_cam1, y0 + Ro, "", "#333333", 2);
    segs.forEach(function (s, i) {
      D.linea(s[1], y0 - s[3], s[2], y0 - s[3], "#333333", 2);
      D.linea(s[1], y0 + s[3], s[2], y0 + s[3], "#333333", 2);
      if (i > 0) {
        var rp = segs[i - 1][3];
        D.linea(s[1], y0 - rp, s[1], y0 - s[3], "#333333", 2);
        D.linea(s[1], y0 + rp, s[1], y0 + s[3], "#333333", 2);
        D.linea(s[1], y0 - Ro, s[1], y0 - rp, "#bbbbbb", 1, [3, 3]);
      }
    });
    D.linea(x_sh0 - 20, y0, x_sh1 + 20, y0, "#7a7a7a", 1, [10, 4, 2, 4]);
    segs.forEach(function (s) {
      var a = s[0], xc = (s[1] + s[2]) / 2, angosto = (s[2] - s[1]) < 135;
      D.texto(xc, top - 6, "Ajuste " + a.letra, 13, null, "s", true);
      D.texto(xc, y0 - Ro + 14, (angosto ? "Ø " : "Casco Ø ") + a.menor.toFixed(3), 11, "#333333", "center");
      D.texto(xc, y0 - 10, (angosto ? "Ø " : "Flecha Ø ") + a.nominal.toFixed(3), 12, "#1d2b3a", null, true);
      D.texto(xc, y0 + 9, "i = " + a.interf.toFixed(3) + '"', 11, "#1d2b3a");
      if (a.estado) D.texto(xc, y0 + s[3] - 12, a.estado, 11, COLOR_ESTADO[a.estado], null, true);
    });
    var hp = r_mun * 1.5;
    D.rect(x_sh0 - 16, y0 - hp, x_sh0 - 4, y0 + hp, "#7b8794", "#3d4650");
    D.linea(18, y0, x_sh0 - 20, y0, "#c0392b", 4, null, "fin");
    D.texto((18 + x_sh0 - 20) / 2, y0 - 12, "EMPUJE", 12, "#c0392b", null, true);
    D.texto(x_sh0 - 10, y0 + hp + 6, "Cabezal", 11, "#3d4650", "n");
    D.texto(x_sh0 - 10, y0 + hp + 20, "de fuerza", 11, "#3d4650", "n");
    var hueco = r_mun + 8, xa_ap = x_cam1 + 4;
    D.rect(xa_ap, y0 - Ro * 0.98, xa_ap + 12, y0 - hueco, "#7b8794", "#3d4650");
    D.rect(xa_ap, y0 + hueco, xa_ap + 12, y0 + Ro * 0.98, "#7b8794", "#3d4650");
    D.texto(xa_ap + 6, y0 - Ro - 4, "Cabezal de apoyo", 11, "#3d4650", "sw");
    var y_bot = y0 + Ro;
    if (res.idx_marcas !== null) {
      var am = res.ajustes[res.idx_marcas];
      segs.forEach(function (s) {
        if (s[0] === am) {
          NOMBRES_MARCAS.forEach(function (nom, k) {
            var xm = s[1] + FRAC_MARCAS[k] * (s[2] - s[1]);
            D.poli([[xm, y_bot + 2], [xm - 5, y_bot + 11], [xm + 5, y_bot + 11]], "#c0392b", "#c0392b");
            D.texto(xm, y_bot + 14, nom, 10, "#c0392b", "n", true);
          });
        }
      });
    }
    var y_d1 = y_bot + 46, y_d2 = y_bot + 72;
    segs.forEach(function (s) {
      D.linea(s[1], y_bot, s[1], y_d2 + 4, "#bdbdbd", 1);
      D.linea(s[1], y_d1, s[2], y_d1, "#333333", 1, null, "ambas");
      D.texto((s[1] + s[2]) / 2, y_d1 - 3, fraccion(s[0].L), 11, "#333333", "s");
    });
    D.linea(x_cam1, y_bot, x_cam1, y_d2 + 4, "#bdbdbd", 1);
    var lc = res.long_camisa || Lc;
    D.linea(x_cam0, y_d2, x_cam1, y_d2, "#333333", 1, null, "ambas");
    D.texto((x_cam0 + x_cam1) / 2, y_d2 - 3, "Longitud de camisa " + fraccion(lc) + "   (suma de ajustes " + fraccion(Lc) + ")", 11, "#333333", "s");
    if (res.long_presion) {
      D.linea(x_sh0, y0 + r_mun, x_sh0, y_d1 + 4, "#bdbdbd", 1);
      D.linea(x_sh0, y_d1, x_cam0, y_d1, "#555555", 1, null, "ambas");
      D.texto((x_sh0 + x_cam0) / 2, y_d1 - 3, fraccion(res.long_presion), 11, "#555555", "s");
      D.texto((x_sh0 + x_cam0) / 2, y_d1 + 3, "a dar con presión", 10, "#555555", "n");
    }
    var filas = [
      ["Ø casco (menor)", function (a) { return a.menor.toFixed(3); }],
      ["Ø flecha máx.", function (a) { return a.maximo.toFixed(3); }],
      ["Ø flecha mín.", function (a) { return a.minimo.toFixed(3); }],
      ["Interferencia", function (a) { return a.interf.toFixed(3); }],
      ["Ø flecha real", function (a) { return a.f_prom !== null ? a.f_prom.toFixed(4) : "—"; }],
      ["Estado", function (a) { return a.estado || "sin medir"; }]
    ];
    var y_t = y_d2 + 24;
    filas.forEach(function (f, k) {
      var yy = y_t + k * 17;
      if (k % 2 === 0) D.rect(6, yy - 8, x_cam1, yy + 8, "#f3f5f8", "");
      D.texto(10, yy, f[0], 11, "#333333", "w", true);
      segs.forEach(function (s) {
        var col = f[0] === "Estado" ? COLOR_ESTADO[s[0].estado] : "#222222";
        D.texto((s[1] + s[2]) / 2, yy, f[1](s[0]), 11, col, "center", f[0] === "Estado");
      });
    });
    D.texto(10, H - 8, "Esquema sin escala vertical: las diferencias de diámetro están exageradas. " +
      "Interferencia de diseño: " + res.i_sel.toFixed(4) + '" por pulgada de diámetro.', 10, "#666666", "sw");
    return D;
  }

  function pasoBonito(rango, n) {
    n = n || 6;
    if (rango <= 0) return 1;
    var bruto = rango / n, mag = Math.pow(10, Math.floor(Math.log10(bruto))), ms = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < ms.length; i++) if (bruto <= ms[i] * mag) return ms[i] * mag;
    return 10 * mag;
  }

  function graficaPresiones(res, p, W, H) {
    W = W || 900; H = H || 420; p = p || PARAM_DEFAULT;
    var D = new Dibujo(W, H), act = res.activos, L = res.L_last;
    if (!act.length || !L) { D.texto(W / 2, H / 2, "Capture los ajustes para ver la gráfica de presión.", 14, "#666666"); return D; }
    var am = res.ajustes[res.idx_marcas];
    D.texto(W / 2, 14, "Presión esperada en el último escalón (ajuste " + am.letra + ", longitud " + fraccion(L) + ")", 14, null, "center", true);
    var ml = 72, mr = 24, mt = 46, mb = 62;
    var valores = [res.psi_max];
    if (res.con_real) valores.push(res.psi_max_real);
    res.marcas.forEach(function (mk) { if (mk.lectura) valores.push(mk.lectura); });
    if (res.consulta.leida) valores.push(res.consulta.leida);
    var ymax_raw = Math.max.apply(null, valores) * 1.12, py = pasoBonito(ymax_raw, 6), ymax = Math.ceil(ymax_raw / py) * py;
    function X(v) { return ml + v / L * (W - ml - mr); }
    function Y(v) { return H - mb - v / ymax * (H - mt - mb); }
    for (var v = 0; v <= ymax + 1e-9; v += py) { D.linea(ml, Y(v), W - mr, Y(v), "#e3e3e3", 1); D.texto(ml - 6, Y(v), miles(v), 10, "#555555", "e"); }
    var px = pasoBonito(L, 7);
    for (var u = 0; u <= L + 1e-9; u += px) {
      D.linea(X(u), mt, X(u), H - mb, "#eeeeee", 1);
      D.texto(X(u), H - mb + 5, fmtG(u), 10, "#555555", "n");
      D.texto(X(u), H - mb + 19, fmtG(L - u), 10, "#999999", "n");
    }
    D.rect(ml, mt, W - mr, H - mb, "", "#888888");
    D.texto(4, H - mb + 5, "Avance (in)", 10, "#555555", "nw");
    D.texto(4, H - mb + 19, "Faltan (in)", 10, "#999999", "nw");
    D.texto(ml, mt - 6, "Presión en manómetro (lb/plg²)", 10, "#555555", "sw");
    var frp = [0, 0.25, 0.5, 0.75, 1];
    function curva(val) { return frp.map(function (f) { return [X(f * L), Y(val * fraccionCurva(p, f))]; }); }
    var sup = curva(res.psi_max), inf = curva(res.psi_min);
    D.poli(sup.concat(inf.slice().reverse()), "#dfeaf7", "");
    function trazo(pts, col, guion) { for (var i = 0; i < pts.length - 1; i++) D.linea(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col, 2, guion); }
    trazo(sup, "#c0392b"); trazo(inf, "#2c6fbb");
    if (res.con_real) trazo(curva(res.psi_max_real), "#8e44ad", [6, 4]);
    res.marcas.forEach(function (mk) {
      var xm = X(mk.frac * L), fin = mk.frac === 1;
      D.circulo(xm, Y(mk.psi_max), 4, "#c0392b", "#ffffff");
      D.circulo(xm, Y(mk.psi_min), 4, "#2c6fbb", "#ffffff");
      D.texto(xm - (fin ? 4 : 0), Y(mk.psi_max) - 7, miles(mk.psi_max), 10, "#c0392b", fin ? "se" : "s");
      D.texto(xm - (fin ? 4 : 0), Y(mk.psi_min) + 7, miles(mk.psi_min), 10, "#2c6fbb", fin ? "ne" : "n");
      D.texto(xm, H - mb - 4, mk.nombre, 10, "#444444", "s", true);
      if (mk.lectura) { var yl = Y(mk.lectura); D.rect(xm - 4, yl - 4, xm + 4, yl + 4, "#111111", "#111111"); }
    });
    var c = res.consulta;
    if (c.avance !== null && c.leida) {
      var xc = X(c.avance * L), yc = Y(c.leida), col = COLOR_RESULTADO[c.resultado] || "#000000";
      D.circulo(xc, yc, 7, col, "#000000", 2);
      D.texto(xc + 10, yc, "Leída " + miles(c.leida) + " a " + fmtG(c.faltan) + '" del final: ' + c.resultado, 11, col, "w", true);
    }
    var lx = ml + 10, ly = mt + 10;
    D.rect(lx - 4, ly - 6, lx + 300, ly + (res.con_real ? 66 : 50), "#ffffff", "#cccccc");
    D.linea(lx, ly + 4, lx + 24, ly + 4, "#c0392b", 2);
    D.texto(lx + 30, ly + 4, "Máxima (i = " + res.i_sel.toFixed(4) + '"/in)', 10, null, "w");
    D.linea(lx, ly + 20, lx + 24, ly + 20, "#2c6fbb", 2);
    D.texto(lx + 30, ly + 20, "Mínima (i = " + res.i_min.toFixed(4) + '"/in)', 10, null, "w");
    D.rect(lx, ly + 31, lx + 24, ly + 41, "#111111", "#111111");
    D.texto(lx + 30, ly + 36, "Lectura real en marca", 10, null, "w");
    if (res.con_real) { D.linea(lx, ly + 52, lx + 24, ly + 52, "#8e44ad", 2, [6, 4]); D.texto(lx + 30, ly + 52, "Máxima estimada con interferencia real", 10, null, "w"); }
    return D;
  }

  function esc(t) {
    return String(t === null || t === undefined ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
  }

  function aSvg(D) {
    var out = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + D.W + '" height="' + D.H + '" viewBox="0 0 ' + D.W + " " + D.H +
      '" font-family="Segoe UI, Roboto, Arial, sans-serif">', '<rect x="0" y="0" width="' + D.W + '" height="' + D.H + '" fill="#ffffff"/>'];
    function f1(v) { return v.toFixed(1); }
    D.items.forEach(function (it) {
      var t = it[0], g = it[1], o = it[2];
      if (t === "line") {
        out.push('<line x1="' + f1(g[0]) + '" y1="' + f1(g[1]) + '" x2="' + f1(g[2]) + '" y2="' + f1(g[3]) + '" stroke="' + o.color +
          '" stroke-width="' + o.ancho + '"' + (o.guion ? ' stroke-dasharray="' + o.guion.join(",") + '"' : "") + "/>");
      } else if (t === "rect") {
        out.push('<rect x="' + f1(Math.min(g[0], g[2])) + '" y="' + f1(Math.min(g[1], g[3])) + '" width="' + f1(Math.abs(g[2] - g[0])) +
          '" height="' + f1(Math.abs(g[3] - g[1])) + '" fill="' + (o.relleno || "none") + '" stroke="' + (o.borde || "none") + '" stroke-width="' + o.ancho + '"/>');
      } else if (t === "poly") {
        out.push('<polygon points="' + g.map(function (q) { return f1(q[0]) + "," + f1(q[1]); }).join(" ") + '" fill="' + (o.relleno || "none") +
          '" stroke="' + (o.borde || "none") + '" stroke-width="' + o.ancho + '"/>');
      } else if (t === "oval") {
        out.push('<ellipse cx="' + f1((g[0] + g[2]) / 2) + '" cy="' + f1((g[1] + g[3]) / 2) + '" rx="' + f1((g[2] - g[0]) / 2) + '" ry="' +
          f1((g[3] - g[1]) / 2) + '" fill="' + (o.relleno || "none") + '" stroke="' + (o.borde || "none") + '" stroke-width="' + o.ancho + '"/>');
      } else if (t === "text") {
        var an = o.ancla, h = "middle";
        if (an !== "center") { if (an.indexOf("w") >= 0) h = "start"; if (an.indexOf("e") >= 0) h = "end"; }
        var dy = an.charAt(0) === "n" ? o.tam * 0.82 : (an.charAt(0) === "s" ? -o.tam * 0.22 : o.tam * 0.35);
        out.push('<text x="' + f1(g[0]) + '" y="' + f1(g[1] + dy) + '" font-size="' + o.tam + '" fill="' + o.color + '" text-anchor="' + h + '"' +
          (o.negrita ? ' font-weight="bold"' : "") + ">" + esc(o.texto) + "</text>");
      }
    });
    out.push("</svg>");
    return out.join("\n");
  }

  // ------------------------------------------------------------ reporte
  function reporteHtml(datos, res, p, logo) {
    p = p || PARAM_DEFAULT;
    function celda(v, cls) { return '<td class="' + (cls || "") + '">' + esc(v) + "</td>"; }
    var filas_aj = res.ajustes.filter(function (a) { return a.L || a.casco.length; }).map(function (a) {
      var cl = { DENTRO: "ok", ARRIBA: "mal", ABAJO: "adv" }[a.estado] || "";
      var cas = a.casco.map(function (v) { return celda(v.toFixed(3)); }).join("");
      for (var i = a.casco.length; i < 4; i++) cas += celda("");
      return "<tr>" + celda(a.letra, "c") + celda(a.L ? fraccion(a.L) : "") + cas + celda(fmt(a.menor)) + celda(fmt(a.oval)) +
        celda(fmt(a.interf)) + celda(fmt(a.maximo), "b") + celda(fmt(a.minimo), "b") + celda(fmt(a.f_prom, 4)) +
        celda(a.estado || "—", cl) + celda(fmt(a.interf_real, 4)) + celda(fmt(a.LD, 2)) + "</tr>";
    }).join("");
    var filas_m = res.marcas.map(function (mk) {
      var cl = { "DENTRO": "ok", "ARRIBA DEL MÁXIMO": "mal", "ABAJO DEL MÍNIMO": "adv" }[mk.resultado] || "";
      return "<tr>" + celda(mk.nombre, "c") + celda(fmt(mk.faltan, 3)) + celda(fmt(mk.ton_min, 0, true)) + celda(fmt(mk.ton_max, 0, true)) +
        celda(fmt(mk.psi_min, 0, true)) + celda(fmt(mk.psi_max, 0, true)) + celda(fmt(mk.lectura, 0, true)) + celda(mk.resultado, cl) + "</tr>";
    }).join("");
    var c = res.consulta, consulta = "";
    if (c.faltan !== null) {
      consulta = "<p><b>Consulta:</b> faltan " + fmtG(c.faltan) + " in " +
        (c.avance !== null ? "(avance " + (c.avance * 100).toFixed(0) + " %), esperada de " + miles(c.psi_min) + " a " + miles(c.psi_max) + " lb/plg²" : "") +
        (c.leida ? "; leída " + miles(c.leida) + " lb/plg² → <b>" + esc(c.resultado) + "</b>" : "") + "</p>";
    }
    var avisos = res.avisos.map(function (x) { return '<li class="' + x[0] + '">' + esc(x[1]) + "</li>"; }).join("");
    var real = res.con_real ? "<tr><th>Estimada con interferencia real</th><td>" + miles(res.psi_max_real) + "</td><td>" + miles(res.psi_min_real) +
      "</td><td>" + miles(res.ton_max_real) + "</td><td>" + miles(res.ton_min_real) + "</td></tr>" : "";
    var etq = ETIQUETAS_INTERFERENCIA[res.i_sel.toFixed(4)] || "";
    var es = res.esfuerzo, secEs = "";
    if (es.Do) {
      var filas_es = res.activos.map(function (a) {
        var L = a.lame, R = a.lame_real;
        return "<tr>" + celda(a.letra, "c") + celda(fmt(a.interf, 4)) + celda(L ? fmt(L.p, 0, true) : "") +
          celda(L ? fmt(L.sig_barreno, 0, true) : "", "b") + celda(L ? (L.uso * 100).toFixed(0) + " %" : "") +
          celda(fmt(a.interf_real, 4)) + celda(R ? fmt(R.p, 0, true) : "") + celda(R ? fmt(R.sig_barreno, 0, true) : "", "b") +
          celda(R ? (R.uso * 100).toFixed(0) + " %" : "") + celda(R ? fmt(R.sig_kt, 0, true) : (L ? fmt(L.sig_kt, 0, true) : "")) + "</tr>";
      }).join("");
      secEs = "<h2>Esfuerzo tangencial en el casco (Lamé) — Ø exterior " + fraccion(es.Do) + ", resistencia " + miles(es.su) + " lb/plg²</h2>" +
        "<table><tr><th>Ajuste</th><th>Interf. diseño (in)</th><th>p contacto</th><th>σt barreno</th><th>% resist.</th><th>Interf. real (in)</th>" +
        "<th>p contacto</th><th>σt barreno</th><th>% resist.</th><th>σt × Kt drenes (" + fmtG(es.kt) + ")</th></tr>" + filas_es + "</table>" +
        "<p style='color:#555'>Camisa hueca sobre flecha sólida (Lamé). E camisa " + fmtG(p.e_hierro / 1e6) + " millones lb/plg², ν " + p.nu_hierro +
        "; E flecha " + fmtG(p.e_acero / 1e6) + " millones, ν " + p.nu_acero + ". La presión de contacto teórica difiere de la empírica del " +
        "procedimiento (4,000 lb/plg²); el valor con Kt es una referencia de la concentración de esfuerzos en los drenes. Presiones y esfuerzos en lb/plg².</p>";
    }
    var chk = datos.checklist || {};
    var filas_ck = CHECKLIST.map(function (ck) {
      var it = chk[ck[0]] || {}, est = it.estado || "";
      return "<tr><td style='text-align:left'>" + esc(ck[1]) + "</td>" + celda(est, { "Sí": "ok", "No": "mal" }[est] || "c") +
        "<td style='text-align:left'>" + esc(it.obs || "") + "</td></tr>";
    }).join("");
    function v(k) { return esc(datos[k] || "") || "—"; }
    var secCk = "<h2>Lista de verificación previa al ensamble</h2><table style='width:85%'><tr><th>Punto</th><th style='width:60px'>Cumple</th><th>Observación</th></tr>" +
      filas_ck + "</table>" +
      "<p><b>Fecha de ensamble:</b> " + v("fecha_ensamble") + " &nbsp; · &nbsp; <b>Supervisor que capturó datos:</b> " + v("supervisor_captura") +
      " &nbsp; · &nbsp; <b>Supervisor que ensambló:</b> " + v("supervisor_ensamble") + "</p>" +
      "<p><b>Revisó:</b> " + v("reviso") + " &nbsp; · &nbsp; <b>Calentamiento:</b> " + v("calentamiento") + " &nbsp; · &nbsp; <b>Resultado del ensamble:</b> " +
      v("resultado_ensamble") + "</p>" + (datos.observaciones ? "<p><b>Observaciones:</b> " + esc(datos.observaciones) + "</p>" : "") +
      (res.relacion_final ? "<p><b>Lectura final / esperada:</b> " + res.relacion_final.toFixed(2) + " (esperada al centro " + miles(res.psi_centro) + " lb/plg²)</p>" : "");
    function fr(x) { return x ? fraccion(x) : "—"; }
    var ahora = new Date();
    var sello = ("0" + ahora.getDate()).slice(-2) + "/" + ("0" + (ahora.getMonth() + 1)).slice(-2) + "/" + ahora.getFullYear() + " " +
      ("0" + ahora.getHours()).slice(-2) + ":" + ("0" + ahora.getMinutes()).slice(-2);
    return "<!DOCTYPE html>\n<html lang=\"es\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
      "<title>Reporte de presiones de ensamble " + esc(datos.camisa || "") + "</title><style>" +
      "@page { size: letter landscape; margin: 12mm; }" +
      "body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; font-size: 11px; color: #222; margin: 16px; }" +
      "h1 { font-size: 17px; margin: 0 0 4px; } h2 { font-size: 13px; margin: 14px 0 4px; border-bottom: 2px solid #1f4e79; color: #1f4e79; }" +
      "table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #b9c3cf; padding: 3px 5px; text-align: right; }" +
      "th { background: #e8eef5; text-align: center; } td.c { text-align: center; font-weight: bold; }" +
      "td.b { font-weight: bold; background: #fff8d6; } .ok { color: #2e7d32; font-weight: bold; }" +
      ".mal, li.error { color: #c62828; font-weight: bold; } .adv, li.aviso { color: #b26a00; font-weight: bold; }" +
      "li.info { color: #444; } li.ok { color: #2e7d32; }" +
      ".datos td { text-align: left; border: none; padding: 2px 8px 2px 0; } .nota { border: 2px solid #c62828; padding: 6px 8px; color: #c62828; font-weight: bold; margin: 10px 0; }" +
      ".firmas { display: flex; justify-content: space-around; margin-top: 22px; } .firmas div { border-top: 1px solid #000; width: 280px; text-align: center; padding-top: 4px; }" +
      ".banner { display: block; width: 100%; height: auto; margin: 0 0 8px; }" +
      ".tabla { overflow-x: auto; } svg { display: block; margin: 0 auto; width: 100%; height: auto; max-width: 1000px; page-break-inside: avoid; }" +
      "@media print { svg { width: auto; height: 76mm; max-width: 100%; } .noimp { display: none; } }" +
      "li, tr, .nota { page-break-inside: avoid; } .pb { page-break-before: always; }" +
      "</style></head><body>" +
      (logo ? '<img class="banner" alt="Atradium" src="' + logo + '">' : "") +
      "<h1>REPORTE DE AJUSTES Y PRESIONES DE ENSAMBLE DE FLECHAS — Ensamble en frío de mazas (I-MA-08)</h1>" +
      '<div class="tabla"><table class="datos"><tr><td><b>O.T.:</b> ' + esc(datos.ot) + "</td><td><b>Cliente:</b> " + esc(datos.cliente) + "</td><td><b>Fecha:</b> " + esc(datos.fecha) + "</td></tr>" +
      "<tr><td><b>Camisa No.:</b> " + esc(datos.camisa) + "</td><td><b>Flecha No.:</b> " + esc(datos.flecha) + "</td><td><b>Tipo de maza:</b> " + esc(datos.tipo) + "</td></tr>" +
      "<tr><td><b>Longitud de camisa:</b> " + fr(res.long_camisa) + "</td><td><b>Medida de flecha:</b> " + fr(res.medida_flecha) + "</td><td><b>Longitud a dar con presión:</b> " + fr(res.long_presion) + "</td></tr>" +
      "<tr><td><b>Ø exterior del casco:</b> " + fr(res.diam_ext_casco) + "</td><td><b>Longitud total de flecha:</b> " + fr(res.long_total_flecha) + "</td><td></td></tr>" +
      "<tr><td><b>Interferencia de diseño:</b> " + res.i_sel.toFixed(4) + '" por pulgada (' + esc(etq) + ")</td><td><b>Presión de contacto:</b> " + miles(res.p_contacto) +
      " lb/plg²</td><td><b>Mínima calculada con:</b> " + res.i_min.toFixed(4) + '"/in</td></tr></table></div>' +
      '<div class="nota">' + esc(NOTA_MATERIAL) + "</div>" +
      "<h2>1. Casco medido y 2. flecha a maquinar (pulgadas)</h2><div class=\"tabla\"><table><tr><th>Ajuste</th><th>Longitud</th><th>Vert. 1</th><th>Horiz. 1</th><th>Vert. 2</th><th>Horiz. 2</th>" +
      "<th>Menor (base)</th><th>Ovalidad</th><th>Interferencia</th><th>Flecha máx.</th><th>Flecha mín.</th><th>Flecha real prom.</th><th>Estado</th><th>Interf. real</th><th>L/D</th></tr>" +
      filas_aj + "</table></div>" +
      "<h2>Presiones de ensamble (marca final)</h2><div class=\"tabla\"><table style=\"width:60%\"><tr><th></th><th>Máxima (lb/plg²)</th><th>Mínima (lb/plg²)</th><th>Máxima (ton)</th><th>Mínima (ton)</th></tr>" +
      "<tr><th>De diseño</th><td><b>" + miles(res.psi_max) + "</b></td><td><b>" + miles(res.psi_min) + "</b></td><td>" + miles(res.ton_max) + "</td><td>" + miles(res.ton_min) + "</td></tr>" + real + "</table></div>" +
      "<h2>Presión esperada en cada marca del último escalón</h2><div class=\"tabla\"><table style=\"width:80%\"><tr><th>Marca</th><th>Faltan (in)</th><th>Fuerza mín. (ton)</th><th>Fuerza máx. (ton)</th>" +
      "<th>Presión mín.</th><th>Presión máx.</th><th>Lectura real</th><th>Resultado</th></tr>" + filas_m + "</table></div>" +
      consulta + '<div class="tabla">' + secEs + "</div>" + secCk +
      "<h2>Revisión</h2><ul>" + avisos + "</ul><p style=\"color:#555\">" + esc(GUIA_PROCEDIMIENTO) + "</p>" +
      '<div class="pb"></div><h2>Diagrama</h2>' + aSvg(diagramaCorte(res, datos, 1000, 600)) +
      "<h2>Presión contra avance</h2>" + aSvg(graficaPresiones(res, p, 1000, 380)) +
      '<div class="firmas"><div>SUPERVISOR DE MAQUINADOS</div><div>INSP. DE ASEG. DE CALIDAD</div></div>' +
      '<p style="color:#888;font-size:9px">Derechos reservados M3M / Atradium 2026 · Generado con Ensamble de Mazas (teléfono) v' + VERSION + " — " + sello +
      ". Constantes: fricción " + p.friccion + ", presión de contacto " + miles(p.presion_contacto_ref) + " lb/plg² a " + p.interferencia_ref +
      '"/in, factores 1.2/0.8/0.9 = ' + p.factor_max + "/" + p.factor_min + "/" + p.factor_practico + ", factor de prensa " + p.factor_prensa + ".</p></body></html>";
  }

  var CM = {
    VERSION: VERSION, LETRAS: LETRAS, NOMBRES_MARCAS: NOMBRES_MARCAS, NOTA_MATERIAL: NOTA_MATERIAL,
    GUIA_PROCEDIMIENTO: GUIA_PROCEDIMIENTO, ETIQUETAS_INTERFERENCIA: ETIQUETAS_INTERFERENCIA, PARAM_DEFAULT: PARAM_DEFAULT,
    CHECKLIST: CHECKLIST, ESTADOS_CHECK: ESTADOS_CHECK, CALENTAMIENTO: CALENTAMIENTO, RESULTADOS_ENSAMBLE: RESULTADOS_ENSAMBLE,
    TIPOS_MAZA: TIPOS_MAZA, leerNum: leerNum, fmt: fmt, miles: miles, fmtG: fmtG, fraccion: fraccion, hoyTexto: hoyTexto,
    datosVacios: datosVacios, calcular: calcular, resumenHistorial: resumenHistorial, diagramaCorte: diagramaCorte,
    graficaPresiones: graficaPresiones, aSvg: aSvg, reporteHtml: reporteHtml, esc: esc, fraccionCurva: fraccionCurva,
    COLOR_ESTADO: COLOR_ESTADO, COLOR_RESULTADO: COLOR_RESULTADO
  };
  global.CM = CM;
  if (typeof module !== "undefined" && module.exports) module.exports = CM;
})(typeof window !== "undefined" ? window : this);
