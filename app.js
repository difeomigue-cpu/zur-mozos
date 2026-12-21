/* ZUR Mozos: toma de pedidos por carpa / mesa. Todo se guarda en este teléfono. */
(function () {
  "use strict";

  // ---------- Datos ----------
  var KEY = "zur-mozos-v1";
  var estado = cargar();

  function nuevoEstado() {
    return {
      ajustes: { carpas: 150, mesas: 20, mozo: "" },
      bloque: { carpas: 0, mesas: 0 },
      cuentas: {},      // "C12" -> { rondas: [ {t, items:[{id,n,p,q}], nota, entregado} ] }
      carrito: {},      // "C12" -> { items: {id: q}, nota: "" }
      historial: [],    // cuentas cerradas
      cambios: {},      // id -> { p: precio, oculto: bool }
      vista: "carpas",
    };
  }
  function cargar() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.ajustes) {
        var base = nuevoEstado();
        for (var k in base) if (!(k in s)) s[k] = base[k];
        if (s.ajustes.carpas === 40) s.ajustes.carpas = 150;
        return s;
      }
    } catch (e) {}
    return nuevoEstado();
  }
  function guardar() {
    try { localStorage.setItem(KEY, JSON.stringify(estado)); }
    catch (e) { if (!guardar.fallo) { guardar.fallo = true; aviso("⚠️ No se pudo guardar en este teléfono."); } }
  }

  // Carta plana con ids estables
  function slug(s) {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  var ITEMS = {}, CATS = [];
  window.ZUR_MENU.forEach(function (g, gi) {
    g.cats.forEach(function (c) {
      var cat = { grupo: gi, nombre: c.nombre, ids: [] };
      c.items.forEach(function (it) {
        var id = slug(c.nombre) + "/" + slug(it[0]);
        ITEMS[id] = { id: id, n: it[0], d: it[1], p0: it[2], cat: c.nombre, grupo: gi };
        cat.ids.push(id);
      });
      CATS.push(cat);
    });
  });
  function precio(id) {
    var c = estado.cambios[id];
    return c && typeof c.p === "number" ? c.p : ITEMS[id].p0;
  }
  function oculto(id) { return !!(estado.cambios[id] && estado.cambios[id].oculto); }

  // ---------- Utilidades ----------
  function $(s) { return document.querySelector(s); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function plata(n) { return "$ " + Math.round(n).toLocaleString("es-AR"); }
  function hora(t) {
    var d = new Date(t);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function nombreLugar(k) { return (k[0] === "C" ? "Carpa " : "Mesa ") + k.slice(1); }
  function totalCuenta(k) {
    var c = estado.cuentas[k]; if (!c) return 0;
    return c.rondas.reduce(function (a, r) {
      return a + r.items.reduce(function (b, i) { return b + i.p * i.q; }, 0);
    }, 0);
  }
  function carrito(k) {
    if (!estado.carrito[k]) estado.carrito[k] = { items: {}, nota: "" };
    return estado.carrito[k];
  }
  function carritoCant(k) {
    var c = estado.carrito[k]; if (!c) return 0;
    var n = 0; for (var id in c.items) n += c.items[id]; return n;
  }
  function carritoTotal(k) {
    var c = estado.carrito[k]; if (!c) return 0;
    var t = 0; for (var id in c.items) if (ITEMS[id]) t += precio(id) * c.items[id]; return t;
  }
  var toastT;
  function aviso(txt) {
    var t = $("#toast"); t.textContent = txt; t.classList.remove("hidden");
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.add("hidden"); }, 2200);
  }
  function vibrar() { try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} }

  // ---------- Modal ----------
  function abrirModal(html, alMontar) {
    var m = $("#modal");
    m.innerHTML = '<div class="hoja">' + html + "</div>";
    m.classList.remove("hidden");
    m.onclick = function (e) { if (e.target === m) cerrarModal(); };
    if (alMontar) alMontar(m);
  }
  function cerrarModal() { var m = $("#modal"); m.classList.add("hidden"); m.innerHTML = ""; }
  function confirmar(titulo, texto, siTxt, fn, clase) {
    abrirModal(
      "<h2>" + esc(titulo) + "</h2><p>" + texto + "</p>" +
      '<div class="btns"><button class="btn ' + (clase || "primario") + '" id="m-si">' + esc(siTxt) + '</button>' +
      '<button class="btn" id="m-no">Volver</button></div>',
      function (m) {
        m.querySelector("#m-si").onclick = function () { cerrarModal(); fn(); };
        m.querySelector("#m-no").onclick = cerrarModal;
      });
  }

  // ---------- Navegación (con el botón Atrás del teléfono) ----------
  function ir(hash) { location.hash = hash; }
  window.addEventListener("hashchange", function () { cerrarModal(); render(); });

  function render() {
    var h = location.hash.replace(/^#\/?/, "");
    var p = h.split("/");
    window.scrollTo(0, 0);
    if (p[0] === "pedido" && p[1]) return pantallaPedido(p[1]);
    if (p[0] === "cuenta" && p[1]) return pantallaCuenta(p[1]);
    if (p[0] === "historial") return pantallaHistorial();
    if (p[0] === "ajustes") return pantallaAjustes();
    if (p[0] === "precios") return pantallaPrecios();
    return pantallaInicio();
  }

  // ---------- 1. Inicio: elegir carpa o mesa ----------
  function pantallaInicio() {
    var v = estado.vista === "mesas" ? "mesas" : "carpas";
    var letra = v === "carpas" ? "C" : "M";
    var n = estado.ajustes[v];
    var html = '<div class="logo-wrap"><img src="img/logo.svg" alt="ZUR"></div>';
    html += '<div class="seg"><button data-v="carpas" class="' + (v === "carpas" ? "on" : "") + '">Carpas</button>' +
      '<button data-v="mesas" class="' + (v === "mesas" ? "on" : "") + '">Mesas</button></div>';
    var abiertas = Object.keys(estado.cuentas).length;
    html += '<div class="leyenda"><span><i style="background:#fff;border:1px solid #d1ab66"></i>Libre</span>' +
      '<span><i style="background:#f2c14e"></i>Falta entregar</span>' +
      '<span><i style="background:#cd6527"></i>Entregado, sin cobrar</span></div>';
    // Bloques de 25 para encontrar rápido la carpa
    var TAM = 25, nb = Math.ceil(n / TAM);
    if (!estado.bloque) estado.bloque = { carpas: 0, mesas: 0 };
    var bl = estado.bloque[v] || 0;
    if (bl >= nb) bl = 0;
    var abiertasAqui = [];
    for (var a = 1; a <= n; a++) if (estado.cuentas[letra + a]) abiertasAqui.push(a);
    html += '<div class="cats bloques"><button data-b="-1" class="' + (bl === -1 ? "on" : "") + '">Con pedido (' + abiertasAqui.length + ")</button>";
    for (var b = 0; b < nb; b++) {
      html += '<button data-b="' + b + '" class="' + (bl === b ? "on" : "") + '">' + (b * TAM + 1) + " a " + Math.min(n, (b + 1) * TAM) + "</button>";
    }
    html += "</div>";
    var nums = [];
    if (bl === -1) nums = abiertasAqui;
    else for (var x = bl * TAM + 1; x <= Math.min(n, (bl + 1) * TAM); x++) nums.push(x);
    html += '<div class="grid-lugares">';
    if (!nums.length) html += '<div class="vacio" style="grid-column:1/-1">No hay ' + v + " con pedido.</div>";
    nums.forEach(function (i) {
      var k = letra + i, c = estado.cuentas[k];
      var pend = c && c.rondas.some(function (r) { return !r.entregado; });
      var cls = "lugar" + (pend ? " pendiente" : c ? " ocupado" : "");
      html += '<div class="' + cls + '"><button class="abrir" data-k="' + k + '">' +
        '<span class="tipo">' + (c && !pend ? "Entregado" : (letra === "C" ? "Carpa" : "Mesa")) + "</span>" +
        '<span class="num">' + i + "</span>" + (c && !pend ? '<span class="monto">' + plata(totalCuenta(k)) + "</span>" : "") + "</button>" +
        (pend ? '<button class="entregar" data-e="' + k + '">Entregar ✓</button>' : "") + "</div>";
    });
    html += "</div>";
    html += '<div class="barra-inferior"><button class="btn" id="b-hist">Cobradas</button>' +
      '<button class="btn" id="b-aj">Ajustes</button></div>';
    $("#app").innerHTML = html;

    document.querySelectorAll(".seg button").forEach(function (b) {
      b.onclick = function () { estado.vista = b.dataset.v; guardar(); render(); };
    });
    document.querySelectorAll(".bloques button").forEach(function (b) {
      b.onclick = function () { estado.bloque[v] = +b.dataset.b; guardar(); render(); };
    });
    var bOn = document.querySelector(".bloques .on"); if (bOn && bOn.scrollIntoView) bOn.scrollIntoView({ inline: "center", block: "nearest" });
    document.querySelectorAll(".entregar").forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.e;
        estado.cuentas[k].rondas.forEach(function (r) { r.entregado = true; });
        guardar(); vibrar(); render();
        aviso(nombreLugar(k) + ": entregado ✓");
      };
    });
    document.querySelectorAll(".lugar .abrir").forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.k;
        ir("#/pedido/" + k);
      };
    });
    $("#b-hist").onclick = function () { ir("#/historial"); };
    $("#b-aj").onclick = function () { ir("#/ajustes"); };
    if (!abiertas && !estado.vistoAyuda) mostrarAyuda();
  }

  function mostrarAyuda() {
    estado.vistoAyuda = true; guardar();
    abrirModal("<h2>Cómo se usa</h2>" +
      "<p><b>1.</b> Tocá el número de la <b>carpa</b> o <b>mesa</b>.</p>" +
      "<p><b>2.</b> Tocá cada producto que te piden. Cada toque suma 1. Con <b>−</b> lo sacás.</p>" +
      "<p><b>3.</b> Tocá el botón verde <b>CONFIRMAR</b>. El pedido queda anotado en esa carpa.</p>" +
      "<p>La cuenta queda guardada en este teléfono. Cuando te pagan, entrás a la carpa y tocás <b>COBRAR Y CERRAR</b>.</p>" +
      '<div class="btns"><button class="btn primario" id="m-ok">Entendido</button></div>',
      function (m) { m.querySelector("#m-ok").onclick = cerrarModal; });
  }

  // ---------- 2. Tomar pedido ----------
  var ui = { grupo: 0, cat: null, buscar: "" };

  function pantallaPedido(k) {
    var lugar = nombreLugar(k);
    var c = estado.cuentas[k];
    var html = '<div class="top"><button class="btn-icon" id="b-volver" aria-label="Volver"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' +
      "<h1>" + lugar + "<small>" + (c ? "Total: " + plata(totalCuenta(k)) : "Sin pedidos todavía") + "</small></h1>" +
      (c ? '<button class="btn-icon cobrar" id="b-cuenta">Cobrar</button>' : "") + "</div>";
    if (c) {
      html += '<div style="padding:10px 12px 0"><div class="card"><div class="ronda-cab"><b>Lo que ya pidió</b>' +
        '<button class="estado ' + (c.rondas.some(function (r) { return !r.entregado; }) ? "pend" : "ok") + '" id="b-detalle">Ver detalle</button></div>';
      resumenItems(c).forEach(function (it) {
        html += '<div class="linea"><span class="q">' + it.q + '×</span><span class="n">' + esc(it.n) + "</span><span>" + plata(it.p * it.q) + "</span></div>";
      });
      var notas = c.rondas.filter(function (r) { return r.nota; }).map(function (r) { return r.nota; });
      if (notas.length) html += '<div class="nota">Aclaraciones: ' + esc(notas.join(" · ")) + "</div>";
      html += '<div class="linea total-linea"><span class="n">Total</span><span>' + plata(totalCuenta(k)) + "</span></div></div>" +
        '<div class="titulo-seccion" style="margin-top:16px">Agregar productos</div></div>';
    }
    html += '<div class="grupos">' + window.ZUR_MENU.map(function (g, i) {
      var corto = ["Sin alcohol", "Con alcohol", "Comida"][i] || g.grupo;
      return '<button style="--c:' + g.color + '" data-g="' + i + '" class="' + (ui.grupo === i && !ui.buscar ? "on" : "") + '">' + corto + "</button>";
    }).join("") + "</div>";
    html += '<div class="cats" id="cats"></div>';
    html += '<div class="buscar"><input id="q" type="search" placeholder="Buscar: coca, licuado, rabas…" value="' + esc(ui.buscar) + '"></div>';
    html += '<div class="lista" id="lista"></div>';
    html += '<div class="barra-inferior" id="barra"></div>';
    $("#app").innerHTML = html;

    $("#b-volver").onclick = function () { ir("#/"); };
    if (c) {
      $("#b-cuenta").onclick = function () { cobrar(k); };
      $("#b-detalle").onclick = function () { ir("#/cuenta/" + k); };
    }
    document.querySelectorAll(".grupos button").forEach(function (b) {
      b.onclick = function () { ui.grupo = +b.dataset.g; ui.cat = null; ui.buscar = ""; $("#q").value = ""; pintarGrupos(); pintarCats(); pintarLista(k); };
    });
    $("#q").oninput = function (e) { ui.buscar = e.target.value; pintarGrupos(); pintarCats(); pintarLista(k); };
    pintarCats(); pintarLista(k); pintarBarra(k);
  }
  function pintarGrupos() {
    document.querySelectorAll(".grupos button").forEach(function (b) {
      b.classList.toggle("on", +b.dataset.g === ui.grupo && !ui.buscar);
    });
  }
  function catsDelGrupo() { return CATS.filter(function (c) { return c.grupo === ui.grupo; }); }
  function pintarCats() {
    var el = $("#cats"); if (!el) return;
    if (ui.buscar) { el.innerHTML = ""; return; }
    var cs = catsDelGrupo();
    if (!ui.cat || !cs.some(function (c) { return c.nombre === ui.cat; })) ui.cat = cs[0].nombre;
    el.innerHTML = cs.map(function (c) {
      return '<button data-c="' + esc(c.nombre) + '" class="' + (c.nombre === ui.cat ? "on" : "") + '">' + esc(c.nombre) + "</button>";
    }).join("");
    el.querySelectorAll("button").forEach(function (b) {
      b.onclick = function () { ui.cat = b.dataset.c; pintarCats(); pintarLista(location.hash.split("/")[2]); };
    });
    var on = el.querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  function idsVisibles() {
    if (ui.buscar) {
      var palabras = slug(ui.buscar).split("-").filter(Boolean);
      return Object.keys(ITEMS).filter(function (id) {
        var it = ITEMS[id];
        if (oculto(id)) return false;
        var txt = slug(it.n + " " + it.d + " " + it.cat).replace(/-/g, " ");
        return palabras.every(function (w) {
          return variantes(w).some(function (v) { return txt.indexOf(v) >= 0; });
        });
      }).slice(0, 60);
    }
    var cat = CATS.filter(function (c) { return c.nombre === ui.cat; })[0];
    return cat ? cat.ids.filter(function (id) { return !oculto(id); }) : [];
  }
  // Palabras que el mozo puede usar y no están tal cual en la carta
  var SINONIMOS = [
    ["hamburguesa", "hambur", "burger", "burguer"],
    ["birra", "cerveza", "heineken", "imperial", "pinta"],
    ["coca", "coca cola"],
    ["gaseosa", "coca", "sprite", "fanta", "schweppes"],
    ["agua", "villavicencio", "levite"],
    ["trago", "cocktail", "coctel", "drink", "daiquiri", "caipirinha", "spritz", "negroni", "tonic"],
    ["milanga", "milanesa"],
    ["cafe", "nespresso", "capuccino", "cortado", "latte"],
    ["jugo", "licuado", "exprimido", "limonada"],
    ["helado", "afogato", "afogatto", "volcan", "brownie"],
    ["champagne", "champan", "espumante", "chandon", "baron b", "moet", "veuve"],
    ["fernet", "branca"],
    ["whisky", "whiskey", "johnnie"],
    ["papa", "papas fritas", "fritas"],
    ["sanguche", "sandwich", "tostado"],
    ["chicos", "infantil"],
    ["postre", "postres", "flan", "helado", "cheesecake", "brownie", "volcan"],
  ];
  function variantes(w) {
    var out = [w];
    SINONIMOS.forEach(function (g) {
      if (g.some(function (x) { return x.indexOf(w) === 0 || w.indexOf(x) === 0; })) out = out.concat(g);
    });
    return out;
  }
  function htmlItem(id, q, conCat) {
    var it = ITEMS[id];
    return '<div class="item' + (q ? " con-cant" : "") + '" data-id="' + id + '">' +
      '<button class="tap" data-a="mas" aria-label="Agregar ' + esc(it.n) + '"></button>' +
      '<div class="info">' + (conCat ? '<div class="cat-mini">' + esc(it.cat) + "</div>" : "") +
      '<div class="nom">' + esc(it.n) + "</div>" + (it.d ? '<div class="desc">' + esc(it.d) + "</div>" : "") +
      '<div class="precio">' + plata(precio(id)) + "</div></div>" +
      '<div class="ctrl">' + (q ? '<button class="menos" data-a="menos" aria-label="Quitar uno">−</button><span class="cant">' + q + "</span>" : "") +
      '<button class="mas" data-a="mas" aria-label="Agregar uno">+</button></div></div>';
  }
  function pintarLista(k) {
    var el = $("#lista"); if (!el) return;
    var ids = idsVisibles(), car = carrito(k);
    if (!ids.length) { el.innerHTML = '<div class="vacio">No encontré nada con “' + esc(ui.buscar) + '”.</div>'; return; }
    el.innerHTML = (ui.buscar ? "" : '<div class="titulo-seccion">' + esc(ui.cat) + "</div>") +
      '<div class="card">' + ids.map(function (id) { return htmlItem(id, car.items[id] || 0, !!ui.buscar); }).join("") + "</div>";
    el.querySelectorAll(".item").forEach(function (row) {
      row.querySelectorAll("[data-a]").forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation();
          var id = row.dataset.id, cur = car.items[id] || 0;
          cur += b.dataset.a === "mas" ? 1 : -1;
          if (cur <= 0) delete car.items[id]; else car.items[id] = cur;
          vibrar(); guardar();
          row.outerHTML = htmlItem(id, cur > 0 ? cur : 0, !!ui.buscar);
          pintarLista(k); pintarBarra(k);
        };
      });
    });
  }
  function pintarBarra(k) {
    var n = carritoCant(k), el = $("#barra"); if (!el) return;
    var volver = '<button class="btn" id="b-carpas" style="flex:0 0 38%">‹ Carpas</button>';
    if (!n) {
      el.innerHTML = volver + '<div class="pista">Tocá los productos para sumarlos</div>';
    } else {
      el.innerHTML = volver + '<button class="btn primario" id="b-rev">Confirmar (' + n + ")" +
        "<small>" + plata(carritoTotal(k)) + "</small></button>";
      $("#b-rev").onclick = function () { revisar(k); };
    }
    $("#b-carpas").onclick = function () {
      if (n) aviso("Lo que anotaste queda guardado en " + nombreLugar(k));
      ir("#/");
    };
  }

  // Revisar y confirmar el pedido
  function revisar(k) {
    var car = carrito(k);
    var ids = Object.keys(car.items).filter(function (id) { return ITEMS[id]; });
    var html = "<h2>" + nombreLugar(k) + " · Revisar pedido</h2>";
    html += '<div class="card">' + ids.map(function (id) { return htmlItem(id, car.items[id], false); }).join("") + "</div>";
    html += '<p style="margin-top:14px"><b>Aclaraciones</b> (opcional)</p><div class="chips-nota">' +
      (ids.some(function (id) { return /licuado/.test(id); }) ? ["Con leche", "Con agua"] : []).concat(
        ["Sin hielo", "Con hielo", "Sin sal", "Bien fría", "Para compartir", "Sin TACC", "Apurado"]).map(function (t) {
        return '<button data-t="' + t + '" class="' + (tieneNota(car.nota, t) ? "on" : "") + '">' + t + "</button>";
      }).join("") + "</div>";
    html += '<textarea id="nota" placeholder="Ej: una limonada sin azúcar">' + esc(car.nota || "") + "</textarea>";
    html += '<div class="total"><span>Total pedido</span><span id="tot">' + plata(carritoTotal(k)) + "</span></div>";
    html += '<div class="btns"><button class="btn primario" id="m-ok">✓ Confirmar pedido</button>' +
      '<button class="btn" id="m-seguir">+ Seguir agregando</button>' +
      '<button class="btn peligro" id="m-borrar">Borrar este pedido</button></div>';
    abrirModal(html, function (m) {
      var nota = m.querySelector("#nota");
      nota.oninput = function () {
        car.nota = nota.value; guardar();
        m.querySelectorAll(".chips-nota button").forEach(function (x) { x.classList.toggle("on", tieneNota(nota.value, x.dataset.t)); });
      };
      m.querySelectorAll(".chips-nota button").forEach(function (b) {
        b.onclick = function () {
          var t = b.dataset.t, partes = nota.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
          var i = partes.map(function (x) { return x.toLowerCase(); }).indexOf(t.toLowerCase());
          if (i >= 0) partes.splice(i, 1); else partes.push(t);
          nota.value = partes.join(", "); nota.oninput(); vibrar();
          m.querySelectorAll(".chips-nota button").forEach(function (x) { x.classList.toggle("on", tieneNota(nota.value, x.dataset.t)); });
        };
      });
      m.querySelectorAll(".item [data-a]").forEach(function (b) {
        b.onclick = function () {
          var id = b.closest(".item").dataset.id, cur = (car.items[id] || 0) + (b.dataset.a === "mas" ? 1 : -1);
          if (cur <= 0) delete car.items[id]; else car.items[id] = cur;
          guardar(); vibrar();
          if (!carritoCant(k)) { cerrarModal(); render(); return; }
          b.closest(".item").outerHTML = cur > 0 ? htmlItem(id, cur, false) : "";
          revisarRefrescar(k);
        };
      });
      m.querySelector("#m-ok").onclick = function () { confirmarPedido(k); };
      m.querySelector("#m-seguir").onclick = function () { cerrarModal(); render(); };
      m.querySelector("#m-borrar").onclick = function () {
        confirmar("¿Borrar el pedido?", "Se borran los productos que todavía no confirmaste.", "Sí, borrar", function () {
          delete estado.carrito[k]; guardar(); render();
        }, "peligro");
      };
    });
  }
  function tieneNota(nota, t) {
    return (nota || "").split(",").some(function (x) { return x.trim().toLowerCase() === t.toLowerCase(); });
  }
  function revisarRefrescar(k) { cerrarModal(); revisar(k); }

  function confirmarPedido(k) {
    var car = carrito(k);
    var items = Object.keys(car.items).filter(function (id) { return ITEMS[id]; }).map(function (id) {
      return { id: id, n: ITEMS[id].n, p: precio(id), q: car.items[id] };
    });
    if (!items.length) return;
    if (!estado.cuentas[k]) estado.cuentas[k] = { abierta: Date.now(), rondas: [] };
    var ronda = { t: Date.now(), items: items, nota: (car.nota || "").trim(), entregado: false };
    estado.cuentas[k].rondas.push(ronda);
    delete estado.carrito[k];
    guardar();
    cerrarModal();
    aviso("✓ Pedido guardado en " + nombreLugar(k));
    render();
  }
  // ---------- 3. Cuenta de la carpa ----------
  function pantallaCuenta(k) {
    var c = estado.cuentas[k];
    if (!c) { ir("#/pedido/" + k); return; }
    var html = '<div class="top"><button class="btn-icon" id="b-volver" aria-label="Volver"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' +
      "<h1>" + nombreLugar(k) + "<small>Cuenta abierta desde las " + hora(c.abierta || c.rondas[0].t) + "</small></h1></div>";
    html += '<div class="panel">';
    html += '<div class="fila-btns"><button class="btn primario" id="b-agregar">+ Agregar pedido</button></div>';
    if (carritoCant(k)) html += '<div class="ayuda">Tenés <b>' + carritoCant(k) + " ítems sin confirmar</b>. Tocá “Agregar pedido” para terminarlo.</div><br>";
    c.rondas.forEach(function (r, i) {
      html += '<div class="card ronda"><div class="ronda-cab"><b>Pedido ' + (i + 1) + " · " + hora(r.t) + "</b>" +
        '<button class="estado ' + (r.entregado ? "ok" : "pend") + '" data-r="' + i + '">' + (r.entregado ? "✓ Entregado" : "Falta entregar") + "</button></div>";
      r.items.forEach(function (it) {
        html += '<div class="linea"><span class="q">' + it.q + "×</span><span class=\"n\">" + esc(it.n) + "</span><span>" + plata(it.p * it.q) + "</span></div>";
      });
      if (r.nota) html += '<div class="nota">Aclaración: ' + esc(r.nota) + "</div>";
      html += '<div class="fila-btns" style="padding:0 12px 12px;margin:0">' +
        '<button class="btn peligro" data-del="' + i + '" style="font-size:17px;min-height:52px">Anular pedido</button></div>';
      html += "</div>";
    });
    html += '<div class="total"><span>Total</span><span>' + plata(totalCuenta(k)) + "</span></div>";
    html += "</div>";
    html += '<div class="barra-inferior"><button class="btn naranja" id="b-cobrar">Cobrar y cerrar<small>' + plata(totalCuenta(k)) + "</small></button></div>";
    $("#app").innerHTML = html;

    $("#b-volver").onclick = function () { ir("#/pedido/" + k); };
    $("#b-agregar").onclick = function () { ir("#/pedido/" + k); };
    document.querySelectorAll("[data-r]").forEach(function (b) {
      b.onclick = function () { var r = c.rondas[+b.dataset.r]; r.entregado = !r.entregado; guardar(); vibrar(); render(); };
    });
    document.querySelectorAll("[data-del]").forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.del;
        confirmar("¿Anular el pedido " + (i + 1) + "?", "Se saca de la cuenta de " + nombreLugar(k) + ". Esto no se puede deshacer.", "Sí, anular", function () {
          c.rondas.splice(i, 1);
          if (!c.rondas.length) { delete estado.cuentas[k]; guardar(); ir("#/"); return; }
          guardar(); render();
        }, "peligro");
      };
    });
    $("#b-cobrar").onclick = function () { cobrar(k); };
  }
  function resumenItems(c) {
    var acc = {};
    c.rondas.forEach(function (r) {
      r.items.forEach(function (i) {
        var key = i.n + "|" + i.p;
        if (!acc[key]) acc[key] = { n: i.n, p: i.p, q: 0 };
        acc[key].q += i.q;
      });
    });
    return Object.keys(acc).map(function (x) { return acc[x]; });
  }
  function cobrar(k) {
    var total = totalCuenta(k);
    var html = "<h2>Cobrar " + nombreLugar(k) + "</h2>" +
      '<div class="total"><span>Total</span><span>' + plata(total) + "</span></div>" +
      "<p>¿Cómo pagó?</p><div class=\"btns\">" +
      ["Efectivo", "Tarjeta", "Transferencia / QR"].map(function (m) {
        return '<button class="btn primario" data-m="' + m + '">' + m + "</button>";
      }).join("") + '<button class="btn" id="m-no">Volver</button></div>';
    abrirModal(html, function (m) {
      m.querySelector("#m-no").onclick = cerrarModal;
      m.querySelectorAll("[data-m]").forEach(function (b) {
        b.onclick = function () {
          var c = estado.cuentas[k];
          estado.historial.unshift({ k: k, abierta: c.abierta, cerrada: Date.now(), pago: b.dataset.m, total: total, items: resumenItems(c), mozo: estado.ajustes.mozo });
          if (estado.historial.length > 2000) estado.historial.length = 2000;
          delete estado.cuentas[k];
          delete estado.carrito[k];
          guardar(); cerrarModal();
          aviso("✓ " + nombreLugar(k) + " cobrada y libre");
          ir("#/");
        };
      });
    });
  }

  // ---------- 4. Historial (cuentas cobradas) ----------
  function pantallaHistorial() {
    var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    var deHoy = estado.historial.filter(function (h) { return h.cerrada >= hoy.getTime(); });
    var totHoy = deHoy.reduce(function (a, h) { return a + h.total; }, 0);
    var porPago = {};
    deHoy.forEach(function (h) { porPago[h.pago] = (porPago[h.pago] || 0) + h.total; });
    var html = '<div class="top"><button class="btn-icon" id="b-volver" aria-label="Volver"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h1>Cuentas cobradas<small>Guardadas en este teléfono</small></h1></div>';
    html += '<div class="panel"><div class="total"><span>Hoy (' + deHoy.length + ")</span><span>" + plata(totHoy) + "</span></div>";
    Object.keys(porPago).forEach(function (p) {
      html += '<div class="linea" style="background:var(--crema);border-radius:12px;margin-bottom:6px"><span class="n">' + esc(p) + "</span><span>" + plata(porPago[p]) + "</span></div>";
    });
    if (!estado.historial.length) html += '<div class="vacio">Todavía no cobraste ninguna cuenta.</div>';
    else {
      html += '<div class="card">';
      estado.historial.slice(0, 200).forEach(function (h) {
        var d = new Date(h.cerrada);
        html += '<div class="hist-item"><div class="h1"><span>' + nombreLugar(h.k) + "</span><span>" + plata(h.total) + "</span></div>" +
          '<div class="h2">' + d.toLocaleDateString("es-AR") + " " + hora(h.cerrada) + " · " + esc(h.pago) + " · " +
          h.items.map(function (i) { return i.q + "× " + esc(i.n); }).join(", ") + "</div></div>";
      });
      html += "</div>";
    }
    html += "</div>";
    $("#app").innerHTML = html;
    $("#b-volver").onclick = function () { ir("#/"); };
  }

  // ---------- 5. Ajustes ----------
  function pantallaAjustes() {
    var a = estado.ajustes;
    var html = '<div class="top"><button class="btn-icon" id="b-volver" aria-label="Volver"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h1>Ajustes</h1></div><div class="panel">';
    html += '<div class="card">';
    html += '<div class="campo"><label>Tu nombre</label><input type="text" id="mozo" value="' + esc(a.mozo || "") + '" style="width:160px;text-align:left"></div>';
    html += stepper("carpas", "Cantidad de carpas", a.carpas) + stepper("mesas", "Cantidad de mesas", a.mesas);
    html += "</div><br>";
    html += '<div class="fila-btns"><button class="btn" id="b-precios">Cambiar precios u ocultar productos</button></div>';
    html += '<div class="fila-btns"><button class="btn" id="b-ayuda">Ver cómo se usa</button></div>';
    html += '<div class="fila-btns"><button class="btn peligro" id="b-borrar-hist">Borrar cuentas cobradas</button></div>';
    html += '<div class="ayuda">Todo se guarda <b>solo en este teléfono</b>. Funciona sin internet. Si desinstalás la app o borrás los datos del navegador, se pierde.</div>';
    html += "</div>";
    $("#app").innerHTML = html;
    $("#b-volver").onclick = function () { ir("#/"); };
    $("#mozo").oninput = function (e) { a.mozo = e.target.value.slice(0, 30); guardar(); };
    document.querySelectorAll(".stepper button").forEach(function (b) {
      b.onclick = function () {
        var key = b.dataset.k, step = +b.dataset.s;
        a[key] = Math.max(0, Math.min(300, a[key] + step));
        b.parentNode.querySelector("span").textContent = a[key]; guardar();
      };
    });
    $("#b-precios").onclick = function () { ir("#/precios"); };
    $("#b-ayuda").onclick = mostrarAyuda;
    $("#b-borrar-hist").onclick = function () {
      confirmar("¿Borrar cuentas cobradas?", "Se borra el historial de cuentas cobradas de este teléfono. Las carpas abiertas no se tocan.", "Sí, borrar", function () {
        estado.historial = []; guardar(); aviso("Historial borrado");
      }, "peligro");
    };
  }
  function stepper(k, label, v) {
    return '<div class="campo"><label>' + label + '</label><div class="stepper"><button data-k="' + k + '" data-s="-5">−</button>' +
      "<span>" + v + '</span><button data-k="' + k + '" data-s="5">+</button></div></div>';
  }

  // ---------- 6. Precios ----------
  function pantallaPrecios() {
    var html = '<div class="top"><button class="btn-icon" id="b-volver" aria-label="Volver"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h1>Precios<small>Tocá el precio para cambiarlo</small></h1></div>';
    html += '<div class="buscar"><input id="q2" type="search" placeholder="Buscar producto"></div><div class="panel" id="plist"></div>';
    $("#app").innerHTML = html;
    $("#b-volver").onclick = function () { ir("#/ajustes"); };
    function pintar(q) {
      q = slug(q || "").replace(/-/g, " ");
      var out = "";
      CATS.forEach(function (c) {
        var ids = c.ids.filter(function (id) { return !q || slug(ITEMS[id].n + " " + c.nombre).replace(/-/g, " ").indexOf(q) >= 0; });
        if (!ids.length) return;
        out += '<div class="titulo-seccion">' + esc(c.nombre) + '</div><div class="card">';
        ids.forEach(function (id) {
          out += '<div class="precio-edit' + (oculto(id) ? " oculto" : "") + '" data-id="' + id + '"><span class="n">' + esc(ITEMS[id].n) + "</span>" +
            '<input type="number" inputmode="numeric" value="' + precio(id) + '"><button class="ocultar">' + (oculto(id) ? "Mostrar" : "Ocultar") + "</button></div>";
        });
        out += "</div>";
      });
      out += '<br><div class="fila-btns"><button class="btn peligro" id="b-reset">Volver a los precios originales</button></div>';
      $("#plist").innerHTML = out;
      document.querySelectorAll(".precio-edit").forEach(function (row) {
        var id = row.dataset.id;
        row.querySelector("input").onchange = function (e) {
          var v = Math.round(+e.target.value);
          if (!(v >= 0)) return;
          estado.cambios[id] = estado.cambios[id] || {};
          estado.cambios[id].p = v; guardar(); aviso("Precio guardado");
        };
        row.querySelector(".ocultar").onclick = function () {
          estado.cambios[id] = estado.cambios[id] || {};
          estado.cambios[id].oculto = !estado.cambios[id].oculto; guardar(); pintar($("#q2").value);
        };
      });
      $("#b-reset").onclick = function () {
        confirmar("¿Volver a la carta original?", "Se deshacen todos los cambios de precio y se muestran todos los productos.", "Sí, restaurar", function () {
          estado.cambios = {}; guardar(); render();
        }, "peligro");
      };
    }
    $("#q2").oninput = function (e) { pintar(e.target.value); };
    pintar("");
  }

  // ---------- Arranque ----------
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () {}); }
  render();
})();
