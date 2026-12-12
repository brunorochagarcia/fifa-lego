/*
 * Guarda de inicialização (JavaScript antigo de propósito, sem módulos):
 * roda antes do jogo e, se o jogo não abrir, mostra na tela o motivo e qual
 * é o navegador. Assim dá para descobrir o problema mesmo de longe, com uma
 * foto da tela.
 */
(function () {
  var ready = false;
  var shown = false;

  function show(title, detail) {
    if (ready || shown) return;
    shown = true;
    var box = document.createElement("div");
    box.setAttribute("role", "alert");
    box.style.cssText =
      "position:fixed;top:0;right:0;bottom:0;left:0;z-index:99;display:flex;align-items:center;justify-content:center;" +
      "padding:20px;background:#8cc7fa;font-family:system-ui,-apple-system,sans-serif;color:#1b1b1b";
    var card = document.createElement("div");
    card.style.cssText =
      "max-width:560px;background:#fffdf5;border:4px solid #1b1b1b;border-radius:18px;padding:20px 22px;" +
      "box-shadow:0 6px 0 #1b1b1b";
    var h = document.createElement("h1");
    h.textContent = "⚠️ " + title;
    h.style.cssText = "margin:0 0 10px;font-size:1.4rem";
    var p = document.createElement("p");
    p.textContent = detail;
    p.style.cssText = "margin:0 0 12px;line-height:1.4";
    var info = document.createElement("pre");
    info.textContent = "Navegador: " + navigator.userAgent;
    info.style.cssText =
      "margin:0 0 14px;padding:10px;background:#eee;border-radius:8px;white-space:pre-wrap;font-size:0.75rem";
    var again = document.createElement("button");
    again.textContent = "🔄 Tentar de novo";
    again.style.cssText =
      "font:inherit;font-weight:800;padding:10px 18px;border:3px solid #1b1b1b;border-radius:999px;background:#f2b705";
    again.onclick = function () {
      location.reload();
    };
    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(info);
    card.appendChild(again);
    box.appendChild(card);
    (document.body || document.documentElement).appendChild(box);
  }

  // O jogo chama isto quando a primeira imagem aparece.
  window.fifaReady = function () {
    ready = true;
  };
  window.fifaFail = function (error) {
    show("O jogo não conseguiu abrir", "Erro: " + ((error && error.message) || String(error)));
  };

  window.addEventListener("error", function (event) {
    show("O jogo não conseguiu abrir", "Erro: " + (event.message || "falha ao carregar um arquivo do jogo"));
  });
  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    show("O jogo não conseguiu abrir", "Erro: " + ((reason && reason.message) || String(reason)));
  });

  // Sem 3D (WebGL) não há jogo: avisa logo, com a dica do que fazer.
  var canvas = document.createElement("canvas");
  var gl = null;
  try {
    gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  } catch (e) {
    gl = null;
  }
  if (!gl) {
    show(
      "Este navegador não liberou o 3D",
      "O jogo precisa de WebGL. Tente atualizar o navegador ou usar o Chrome/Edge, e veja se a " +
        "\"aceleração de hardware\" está ligada nas configurações.",
    );
  }

  // Navegador antigo demais nem chega a rodar o jogo: depois de um tempo, explica.
  setTimeout(function () {
    show(
      "O jogo está demorando para abrir",
      "Pode ser a internet lenta ou um navegador antigo. Se continuar assim, atualize o navegador " +
        "(Safari 16.4 ou mais novo, ou Chrome/Edge/Firefox atualizados).",
    );
  }, 20000);
})();
