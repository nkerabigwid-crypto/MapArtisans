/**
 * Fenêtre de l'assistant MapArtisans, à poser sur le site d'une entreprise :
 *
 *   <script src="https://mapartisans.com/assistant.js" data-cle="wk_…" async></script>
 *
 * Tout vit dans un « shadow root » : les styles du site hôte n'entrent pas, les
 * nôtres ne sortent pas. Aucun cookie. Chaque texte reçu est écrit avec
 * textContent, jamais comme du HTML.
 */
(function () {
  "use strict";
  var script = document.currentScript || document.querySelector("script[data-cle]");
  if (!script || !script.src) return;
  var cle = script.getAttribute("data-cle");
  if (!cle || window.__assistantMapArtisans) return;
  window.__assistantMapArtisans = true;

  var base = new URL(script.src).origin;
  var enPage = script.getAttribute("data-mode") === "page";
  var MEMOIRE = "assistant-mapartisans:" + cle;
  var TRENTE_JOURS = 30 * 24 * 3600 * 1000;
  var TOURS_MAX = 24;

  /* La conversation reste chez le visiteur. Il la retrouve pendant trente jours. */
  function relire() {
    try {
      var m = JSON.parse(localStorage.getItem(MEMOIRE) || "null");
      if (m && Date.now() - m.le < TRENTE_JOURS && Array.isArray(m.tours)) return m.tours;
    } catch {}
    return [];
  }
  function garder(tours) {
    try {
      localStorage.setItem(MEMOIRE, JSON.stringify({ le: Date.now(), tours: tours.slice(-TOURS_MAX) }));
    } catch {}
  }
  function oublier() {
    try {
      localStorage.removeItem(MEMOIRE);
    } catch {}
  }

  function el(balise, classe, texte) {
    var n = document.createElement(balise);
    if (classe) n.className = classe;
    if (texte) n.textContent = texte;
    return n;
  }

  fetch(base + "/api/assistant/widget?cle=" + encodeURIComponent(cle))
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (infos) {
      if (infos) return afficher(infos);
      var hote = enPage && document.getElementById("assistant-mapartisans");
      if (hote) hote.textContent = "Cet assistant n'est pas disponible pour le moment.";
    })
    .catch(function () {});

  function afficher(infos) {
    var tours = relire();
    var occupe = false;
    var hote = (enPage && document.getElementById("assistant-mapartisans")) || el("div");
    if (!hote.isConnected) document.body.appendChild(hote);
    hote.textContent = "";
    var racine = hote.attachShadow({ mode: "open" });

    var style = el("style");
    style.textContent = CSS;
    racine.appendChild(style);

    var boite = el("div", enPage ? "boite page" : "boite");
    if (/^#[0-9a-f]{6}$/i.test(infos.couleur)) boite.style.setProperty("--c", infos.couleur);
    racine.appendChild(boite);

    var bulle = el("button", "bulle", "Une question ?");
    bulle.type = "button";
    bulle.setAttribute("aria-expanded", "false");
    if (!enPage) boite.appendChild(bulle);

    var fenetre = el("section", "fenetre");
    fenetre.setAttribute("aria-label", "Assistant virtuel de " + infos.nom);
    if (!enPage) fenetre.hidden = true;
    boite.appendChild(fenetre);

    var tete = el("header", "tete");
    var titres = el("div");
    titres.appendChild(el("strong", "", infos.nom));
    titres.appendChild(el("span", "", "Assistant virtuel, jour et nuit"));
    tete.appendChild(titres);
    var fermer = el("button", "fermer", "×");
    fermer.type = "button";
    fermer.setAttribute("aria-label", "Fermer l'assistant");
    if (!enPage) tete.appendChild(fermer);
    fenetre.appendChild(tete);

    var fil = el("div", "fil");
    fil.setAttribute("role", "log");
    fil.setAttribute("aria-live", "polite");
    fil.tabIndex = 0;
    fenetre.appendChild(fil);

    var forme = el("form", "forme");
    var champ = el("textarea", "champ");
    champ.rows = 1;
    champ.maxLength = 1000;
    champ.placeholder = "Votre question";
    champ.setAttribute("aria-label", "Votre question");
    var envoyer = el("button", "envoyer", "Envoyer");
    envoyer.type = "submit";
    forme.appendChild(champ);
    forme.appendChild(envoyer);
    fenetre.appendChild(forme);

    var note = el("p", "note", "Réponses écrites par une IA (OpenAI, États-Unis). La conversation reste sur cet appareil. ");
    var effacer = el("button", "lien", "Effacer");
    effacer.type = "button";
    note.appendChild(effacer);
    note.appendChild(document.createTextNode(" · "));
    var donnees = el("a", "lien", "Protection des données");
    donnees.href = base + "/confidentialite";
    donnees.target = "_blank";
    donnees.rel = "noopener";
    note.appendChild(donnees);
    fenetre.appendChild(note);

    function ecrire(role, texte) {
      var m = el("p", "msg " + role, texte);
      fil.appendChild(m);
      fil.scrollTop = fil.scrollHeight;
      return m;
    }

    function accueil() {
      fil.textContent = "";
      if (tours.length) {
        tours.forEach(function (t) {
          ecrire(t.role, t.content);
        });
        return;
      }
      ecrire("assistant", "Bonjour ! Posez votre question, je réponds tout de suite.");
      var choix = el("div", "choix");
      (infos.suggestions || []).forEach(function (q) {
        var b = el("button", "", q);
        b.type = "button";
        b.onclick = function () {
          demander(q);
        };
        choix.appendChild(b);
      });
      fil.appendChild(choix);
    }

    function demander(texte) {
      texte = texte.trim();
      if (!texte || occupe) return;
      occupe = true;
      envoyer.disabled = true;
      var choix = fil.querySelector(".choix");
      if (choix) choix.remove();
      ecrire("user", texte);
      var attente = ecrire("assistant attente", "…");
      attente.setAttribute("aria-label", "L'assistant écrit");

      fetch(base + "/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgetKey: cle, message: texte, historique: tours }),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (!d || !d.reponse) throw new Error("vide");
          attente.remove();
          ecrire("assistant", d.reponse);
          tours.push({ role: "user", content: texte }, { role: "assistant", content: d.reponse });
          tours = tours.slice(-TOURS_MAX);
          garder(tours);
        })
        .catch(function () {
          attente.remove();
          ecrire("assistant", "Je n'arrive pas à répondre pour l'instant. Contactez directement l'entreprise.");
          // La question revient dans le champ : la retaper serait une punition.
          if (!champ.value) champ.value = texte;
        })
        .then(function () {
          occupe = false;
          envoyer.disabled = false;
          fil.scrollTop = fil.scrollHeight;
        });
    }

    forme.onsubmit = function (e) {
      e.preventDefault();
      if (occupe) return;
      var t = champ.value;
      champ.value = "";
      demander(t);
    };
    champ.onkeydown = function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        forme.requestSubmit();
      }
    };
    effacer.onclick = function () {
      tours = [];
      oublier();
      accueil();
    };

    function basculer(ouvre) {
      fenetre.hidden = !ouvre;
      bulle.hidden = ouvre;
      bulle.setAttribute("aria-expanded", String(ouvre));
      if (ouvre) {
        fil.scrollTop = fil.scrollHeight;
        champ.focus();
      } else bulle.focus();
    }
    bulle.onclick = function () {
      basculer(true);
    };
    fermer.onclick = function () {
      basculer(false);
    };
    if (!enPage) {
      fenetre.onkeydown = function (e) {
        if (e.key === "Escape") basculer(false);
      };
    }
    accueil();
  }

  var CSS = [
    ":host{all:initial}",
    "*{box-sizing:border-box}[hidden]{display:none!important}",
    ".boite{--c:#7c3aed;position:fixed;right:16px;bottom:16px;z-index:2147483000;font:16px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#141821;text-align:left}",
    ".boite.page{position:static;height:100%}",
    "button{font:inherit;cursor:pointer}",
    "button:focus-visible,a:focus-visible,textarea:focus-visible,.fil:focus-visible{outline:2px solid var(--c);outline-offset:2px}",
    ".bulle{border:0;border-radius:999px;background:var(--c);color:#fff;font-weight:600;padding:14px 20px;box-shadow:0 6px 20px rgba(20,24,33,.25)}",
    ".fenetre{display:flex;flex-direction:column;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 32px));height:min(560px,calc(100dvh - 32px));background:#fff;border:1px solid #e9e2dc;border-radius:18px;overflow:hidden;box-shadow:0 12px 40px rgba(20,24,33,.22)}",
    ".page .fenetre{width:100%;height:100%;box-shadow:none}",
    ".tete{display:flex;justify-content:space-between;align-items:center;gap:12px;background:var(--c);color:#fff;padding:12px 16px}",
    ".tete strong,.tete span{display:block}.tete strong{font-size:17px}.tete span{font-size:13px}",
    ".fermer{border:0;background:transparent;color:#fff;font-size:28px;line-height:1;width:44px;height:44px;margin:-6px -10px -6px 0}",
    ".tete button:focus-visible{outline-color:#fff}",
    ".fil{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:16px;display:flex;flex-direction:column;gap:10px;background:#fdf8f4}",
    ".msg{margin:0;padding:10px 14px;border-radius:16px;max-width:86%;white-space:pre-wrap;overflow-wrap:anywhere}",
    ".assistant{align-self:flex-start;background:#fff;border:1px solid #e9e2dc;border-bottom-left-radius:4px}",
    ".user{align-self:flex-end;background:var(--c);color:#fff;border-bottom-right-radius:4px}",
    ".attente{letter-spacing:3px}",
    ".choix{display:flex;flex-direction:column;align-items:flex-start;gap:8px}",
    ".choix button{border:1px solid var(--c);background:#fff;color:#141821;border-radius:14px;padding:10px 14px;text-align:left;min-height:44px}",
    ".forme{display:flex;gap:8px;padding:10px 12px 6px;background:#fff;border-top:1px solid #e9e2dc}",
    ".champ{flex:1;min-width:0;font:inherit;color:inherit;border:1px solid #c5bdb6;border-radius:12px;padding:10px 12px;resize:none;background:#fff;field-sizing:content;max-height:110px}",
    ".envoyer{border:0;border-radius:12px;background:var(--c);color:#fff;font-weight:600;padding:0 16px;min-height:44px}",
    ".envoyer:disabled{opacity:.5;cursor:default}",
    ".note{margin:0;padding:4px 14px 12px;background:#fff;font-size:12px;line-height:1.5;color:#5d6373}",
    ".lien{border:0;background:none;padding:0;color:inherit;text-decoration:underline;font-size:12px}",
  ].join("");
})();
