/* =========================================================
   CPPEM · VADE-MECUM 2026 — PMPE, PCPE e PPPE, grátis
   -----------------------------------------------------
   A página tem um trabalho só: capturar o lead e entregar o
   PDF NA HORA. O caminho é sempre o mesmo:

     escolhe o concurso → abre os dados
     submit → valida → dispara o Lead (painel)
            → baixa o PDF → troca o cartão → grava na planilha

   O download acontece DENTRO do submit, sem esperar a
   planilha: ainda é o gesto do usuário, e é isso que impede
   o navegador de barrar o download. A gravação vai em
   paralelo com `keepalive`, então ela termina mesmo que a
   pessoa feche a aba logo depois de baixar.

   O download usa um clique sintético em um <a download> em vez
   de window.location: trocar a location por um PDF faz o
   navegador abrir o visualizador embutido em algumas
   plataformas e a pessoa sai da página.
   ========================================================= */
(function () {
  "use strict";

  var CONFIG = {

    /* Apps Script publicado como "App da Web" na planilha de leads do CPPEM
       (o mesmo /exec usado pelas outras landings). O ?aba=NOME escolhe a aba
       de destino e ela é criada se não existir. */
    sheetBase: "https://script.google.com/macros/s/AKfycbxdFplWVSfhTjvyIA7HIWb645xRjGNhBVhTdTf5UMjo0lSpW_A_jCuys0qB4uImKXPQ/exec",

    /* Rótulo do evento no dataLayer. NÃO vai para a planilha: o que separa
       os leads é a aba de cada Vade-Mecum (CATALOGO) e a Pagina URL. */
    pagina: "Vade-Mecum 2026"
  };

  /* =========================================================
     CATÁLOGO — um lugar só por Vade-Mecum

     A chave é o value do rádio no index.html. Cada item diz qual PDF
     entregar, com que nome ele é salvo e em que aba da planilha o lead cai
     (o Apps Script cria a aba se ela não existir). O caminho e o nome do
     arquivo também aparecem no vercel.json: trocou aqui, troque lá.
     ========================================================= */
  var CATALOGO = {
    pmpe: { nome: "Vade-Mecum PMPE 2026", pdf: "public/vade-mecum-pmpe-2026.pdf", arquivo: "Vade-Mecum PMPE 2026 - CPPEM.pdf", aba: "VADEMECUM_PMPE" },
    pcpe: { nome: "Vade-Mecum PCPE 2026", pdf: "public/vade-mecum-pcpe-2026.pdf", arquivo: "Vade-Mecum PCPE 2026 - CPPEM.pdf", aba: "VADEMECUM_PCPE" },
    pppe: { nome: "Vade-Mecum PPPE 2026", pdf: "public/vade-mecum-pppe-2026.pdf", arquivo: "Vade-Mecum PPPE 2026 - CPPEM.pdf", aba: "VADEMECUM_PPPE" }
  };

  function escolhido() {
    var r = document.querySelector('input[name="concurso"]:checked');
    return r && CATALOGO[r.value] ? r.value : "";
  }


  /* =========================================================
     Emissor de Lead — Modelo A (TRACKING.md §5): quem dispara é o PAINEL

     REGRA DE OURO: deve existir EXATAMENTE UM emissor de Lead.

     A regra de conversão do painel da PixelX dispara no evento `submit`,
     vinculada ao id do <form> (IPEyzyfmJhKQEYIXAlZH). É por isso que a
     barreira lá embaixo PROPAGA quando os dados são válidos: cortar a
     propagação ali zeraria a conversão.

     Consequência obrigatória (§11-D): este site NÃO pode ter emissor
     próprio. Nada de `fbq`, nada de push de Lead no dataLayer, nada de
     chamada manual à PixelX — e por isso não existe nenhuma aqui.

     POR QUE NÃO O MODELO B (chamada manual no site)

     Uma chamada manual a `send_event` é NÃO-ROTEADA: não passa por regra de
     conversão nenhuma, então a PixelX entrega pelo padrão da conta — que
     pode ser todos os destinos ou nenhum. Foi o que aconteceu no PMPE
     (§8.7), onde o Lead manual não chegou a tag Meta nenhuma.

     Quem roteia é a REGRA, e a regra só existe atrelada ao id do <form>.
     ========================================================= */
  var PHONE_MODE = "celular_br";  // "celular_br" | "celular_ou_fixo_br" | "internacional"

  /* Os ids vêm da nomenclatura canônica (§6.0) e são o vínculo com o painel:
     não renomeie nenhum sem trocar também no index.html. */
  var form          = document.getElementById("IPEyzyfmJhKQEYIXAlZH");
  var nomeInput     = document.getElementById("lead_name");
  var emailInput    = document.getElementById("lead_email");
  var telefoneInput = document.getElementById("lead_phone");

  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  /* =========================================================
     UTMs — first touch

     As UTMs só existem na URL do PRIMEIRO acesso. Se a pessoa recarrega,
     volta pelo histórico, ou o link do anúncio passa por um redirect, o
     ?utm_source= já não está mais lá na hora do submit — e o lead chegaria
     na planilha sem origem nenhuma. Por isso gravamos no load e lemos do
     storage no envio. O try/catch cobre navegador com storage bloqueado
     (aba anônima, ITP), onde o comportamento volta a ser o antigo em vez de
     quebrar o formulário.
     ========================================================= */
  var UTM_CAMPOS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];

  (function guardarUTMs() {
    var qs = new URLSearchParams(window.location.search);
    UTM_CAMPOS.forEach(function (chave) {
      var valor = qs.get(chave);
      if (!valor) return;
      try { sessionStorage.setItem(chave, valor); } catch (e) { /* sem storage */ }
    });
  })();

  function utm(chave) {
    var daUrl = new URLSearchParams(window.location.search).get(chave);
    if (daUrl) return daUrl;
    try { return sessionStorage.getItem(chave) || ""; } catch (e) { return ""; }
  }

  function track(evento, dados) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(Object.assign({ event: evento, pagina: CONFIG.pagina }, dados || {}));
  }

  /* =========================================================
     BARRA FIXA DO CELULAR

     Ela só aparece quando o formulário NÃO está à vista. Enquanto ele está
     na tela, a barra seria concorrência dele — dois caminhos para a mesma
     ação, disputando o mesmo polegar.

     O IntersectionObserver observa o cartão do formulário, não a posição de
     rolagem: assim a regra continua valendo se o layout mudar de altura.
     Sem suporte, a barra fica escondida — ela é reforço, não o único
     caminho para o cadastro.
     ========================================================= */
  (function barraFixa() {
    var dock = document.getElementById("dock");
    var alvo = document.getElementById("cardForm");
    if (!dock || !alvo || !("IntersectionObserver" in window)) return;

    dock.hidden = false;

    var obs = new IntersectionObserver(function (entradas) {
      dock.classList.toggle("is-on", !entradas[0].isIntersecting);
    }, { threshold: 0 });

    obs.observe(alvo);

    /* Depois do cadastro a barra não tem mais o que oferecer: o cartão de
       confirmação substitui o formulário, e insistir em "quero o material"
       ali seria pedir de novo o que a pessoa acabou de fazer. */
    window.esconderDock = function () {
      obs.disconnect();
      dock.classList.remove("is-on");
    };
  })();

  /* Cada gancho avisa de ONDE a pessoa voltou para o formulário — é o que
     mostra, depois, qual deles vale a pena manter. */
  Array.prototype.forEach.call(document.querySelectorAll(".js-ancora"), function (a) {
    a.addEventListener("click", function () {
      var local = a.getAttribute("data-escolher") ? "card-" + a.getAttribute("data-escolher")
                : a.closest("header") ? "header"
                : a.closest(".dock")  ? "barra-fixa"
                : a.closest("#equipe") ? "equipe"
                : "faixa-final";
      track("clique_ancora", { local: local });
    });
  });

  /* =========================================================
     ESCOLHA DO VADE-MECUM

     Os dados só abrem depois da escolha: é o passo 1 do cartão. Os cards
     da seção de baixo (data-escolher) marcam a opção e levam ao formulário.
     ========================================================= */
  var dados = document.getElementById("dados");
  var radios = document.querySelectorAll('input[name="concurso"]');

  function abrirDados(foco) {
    if (!dados || dados.classList.contains("is-open")) return;
    dados.classList.add("is-open");
    if (foco && nomeInput && !nomeInput.value) {
      /* preventScroll: no celular o teclado subindo já leva a tela até lá. */
      setTimeout(function () { nomeInput.focus({ preventScroll: true }); }, 60);
    }
  }

  Array.prototype.forEach.call(radios, function (r) {
    r.addEventListener("change", function () {
      if (!r.checked) return;
      clearErroEscolha();
      track("escolha_vade_mecum", { concurso: r.value });
      abrirDados(true);
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll("[data-escolher]"), function (a) {
    a.addEventListener("click", function () {
      var r = document.querySelector('input[name="concurso"][value="' + a.getAttribute("data-escolher") + '"]');
      if (r && !r.checked) {
        r.checked = true;
        r.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  });

  /* Voltou pelo histórico com a opção já marcada: abre direto. */
  if (escolhido()) abrirDados(false);

  function setErroEscolha(msg) {
    var fs = document.getElementById("escolha");
    var span = document.querySelector('[data-error-for="concurso"]');
    if (fs) fs.classList.add("has-error");
    if (span) span.textContent = msg;
  }
  function clearErroEscolha() {
    var fs = document.getElementById("escolha");
    var span = document.querySelector('[data-error-for="concurso"]');
    if (fs) fs.classList.remove("has-error");
    if (span) span.textContent = "";
  }

  /* =========================================================
     MÁSCARA DO WHATSAPP

     A PixelX aplica a máscara dela no campo .pxa_mask_phone, mas só depois
     do start() async — e se o GTM estiver bloqueado, nunca. Esta máscara é
     a rede de segurança: ela só entra se, no primeiro toque no campo, não
     existir sinal da PixelX. Rodar as duas juntas embaralharia o valor a
     cada tecla.
     ========================================================= */
  (function mascara() {
    if (!telefoneInput) return;

    var ativa = null;   // null = ainda não decidido

    /* Cada faixa acrescenta um separador e nunca mexe nos anteriores: assim o
       número já digitado não se remonta sob o dedo de quem está digitando. */
    function formatar(v) {
      var d = v.replace(/\D/g, "").slice(0, 11);
      if (!d.length)     return "";
      if (d.length <= 2) return "(" + d;
      if (d.length <= 3) return "(" + d.slice(0, 2) + ") " + d.slice(2);
      if (d.length <= 7) return "(" + d.slice(0, 2) + ") " + d.slice(2, 3) + " " + d.slice(3);
      return "(" + d.slice(0, 2) + ") " + d.slice(2, 3) + " " + d.slice(3, 7) + "-" + d.slice(7);
    }

    telefoneInput.addEventListener("input", function () {
      if (ativa === null) {
        ativa = !(window.pixel_x_app && typeof window.pixel_x_app.send_event === "function");
      }
      if (!ativa) return;

      /* Só reescreve quando o cursor está no fim do campo. Editando o meio do
         número, reatribuir o value jogaria o cursor para a ponta a cada
         tecla. */
      var noFim = telefoneInput.selectionStart === telefoneInput.value.length;
      var novo = formatar(telefoneInput.value);
      if (novo === telefoneInput.value || !noFim) return;
      telefoneInput.value = novo;
    });
  })();

  /* =========================================================
     VALIDAÇÃO
     ========================================================= */
  /* A chave do erro é o `name` canônico ("name" | "email" | "phone") e o id
     do input é "lead_" + essa chave. O prefixo mora só aqui: é o único ponto
     que amarra as duas convenções. */
  function campoDe(chave) {
    var alvo = document.getElementById("lead_" + chave);
    return alvo ? alvo.closest(".field") : null;
  }

  function setError(chave, msg) {
    var campo = campoDe(chave);
    var span = document.querySelector('[data-error-for="' + chave + '"]');
    if (campo) campo.classList.add("has-error");
    if (span) span.textContent = msg;
  }

  function clearError(chave) {
    var campo = campoDe(chave);
    var span = document.querySelector('[data-error-for="' + chave + '"]');
    if (campo) campo.classList.remove("has-error");
    if (span) span.textContent = "";
  }

  function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }

  /* Nome E sobrenome: duas palavras de 2+ letras. Uma palavra só ("Maria")
     passa na checagem de tamanho mas não é o que o campo pede, e é isso que
     chega torto na planilha e no disparo de e-mail. */
  function isNomeCompleto(v) {
    var partes = v.trim().split(/\s+/).filter(function (p) { return p.length >= 2; });
    return partes.length >= 2;
  }

  /* §7.7 — conta DÍGITOS, não caracteres, e remove o "+55" da máscara pelo
     "+" literal. Remover pelos dígitos seria ambíguo: o DDD 55 existe
     (Santa Maria/RS). */
  function isPhone(v) {
    var d = v.trim().replace(/^\+\s*55\s*/, "").replace(/\D/g, "");
    if (PHONE_MODE === "celular_ou_fixo_br") return d.length === 10 || d.length === 11;
    if (PHONE_MODE === "internacional")      return d.length >= 8 && d.length <= 15;
    return d.length === 11 && d[2] === "9";   // celular_br (padrão)
  }

  /* Normaliza para E.164 brasileiro. Meta e Google casam telefone por E.164;
     sem o código do país, "81999967415" vira "+81999967415" — que é Japão — e
     o match falha. */
  function toE164(v) {
    var d = String(v || "").trim().replace(/^\+\s*55\s*/, "").replace(/\D/g, "");
    if (d.length > 11 && d.indexOf("55") === 0) d = d.slice(2);   // país sem "+"
    return d ? "+55" + d : "";
  }

  function validate() {
    var ok = true;
    var nome  = nomeInput     ? nomeInput.value.trim()     : "";
    var email = emailInput    ? emailInput.value.trim()    : "";
    var tel   = telefoneInput ? telefoneInput.value.trim() : "";

    ["name", "email", "phone"].forEach(clearError);
    clearErroEscolha();

    if (!escolhido()) {
      setErroEscolha("Escolha qual Vade-Mecum você quer.");
      return false;   // sem escolha os dados nem estão à vista
    }

    if (!isNomeCompleto(nome)) { setError("name", "Informe nome e sobrenome."); ok = false; }
    if (!isEmail(email))       { setError("email", "Informe um e-mail válido."); ok = false; }
    if (!isPhone(tel))         { setError("phone", "Informe seu WhatsApp com DDD."); ok = false; }

    return ok;
  }

  /* =========================================================
     NENHUM EMISSOR DE LEAD AQUI — E ISSO É DE PROPÓSITO (§11-D)

     No Modelo A quem dispara o Lead é a regra do painel, no `submit`. Um
     `pixel_x_app.send_event` aqui seria um SEGUNDO emissor: a Falha B da
     doc, o Lead chegando dobrado no Meta.

     Se algum dia for preciso voltar ao Modelo B, não basta acrescentar a
     chamada: é preciso DESLIGAR antes a regra do painel e cortar a
     propagação na barreira de submit lá embaixo.
     ========================================================= */

  /* =========================================================
     ENTREGA DO PDF

     O arquivo vem do CATALOGO. O <a id="okDownload"> do cartão recebe o
     href e o nome do escolhido antes do download, e o automático lê dali:
     o botão "Baixar novamente" entrega sempre o mesmo arquivo.
     ========================================================= */
  function baixarPDF(origem) {
    var link = document.getElementById("okDownload");
    var item = CATALOGO[escolhido()];
    if (!link || !item) return;

    if (origem === "auto") {
      link.setAttribute("href", item.pdf);
      link.setAttribute("download", item.arquivo);
    }

    track("download_material", { origem: origem, concurso: escolhido() });

    /* O manual deixa o navegador seguir o link nativamente; chamar
       link.click() aqui dentro reentraria no próprio listener. */
    if (origem !== "auto") return;

    var temp = document.createElement("a");
    temp.href = link.getAttribute("href");
    temp.setAttribute("download", link.getAttribute("download") || "");
    temp.style.display = "none";
    document.body.appendChild(temp);
    temp.click();
    document.body.removeChild(temp);
  }

  var btnBaixar = document.getElementById("okDownload");
  if (btnBaixar) {
    btnBaixar.addEventListener("click", function () { baixarPDF("botao"); });
  }

  /* =========================================================
     TELA DE CONFIRMAÇÃO
     ========================================================= */
  function mostrarConfirmacao() {
    var cardForm = document.getElementById("cardForm");
    var cardOk   = document.getElementById("cardOk");
    if (!cardOk) return;

    var nome = document.getElementById("okNome");
    var item = CATALOGO[escolhido()];
    if (nome && item) nome.textContent = item.nome;

    if (cardForm) cardForm.hidden = true;
    cardOk.hidden = false;

    if (typeof window.esconderDock === "function") window.esconderDock();

    cardOk.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* =========================================================
     GRAVAÇÃO NA PLANILHA

     no-cors: o Apps Script não devolve cabeçalho CORS, então a resposta
     fica invisível de propósito — quem confirma a gravação é a planilha.
     keepalive: a requisição sobrevive se a pessoa fechar a aba logo depois
     de baixar. Uma nova tentativa se a rede falhar na primeira.
     ========================================================= */
  function gravarLead(url, payload, tentativa) {
    fetch(url, {
      method: "POST",
      mode: "no-cors",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).catch(function (err) {
      console.error("[Form] Erro ao gravar lead:", err);
      if ((tentativa || 1) < 2) {
        setTimeout(function () { gravarLead(url, payload, 2); }, 2000);
      }
    });
  }

  /* =========================================================
     ENVIO

     §7.6 — NÃO chamar form.reset(): a PixelX lê os campos no blur e o
     reset pode fazê-la gravar valores vazios. A página não navega: troca o
     cartão, então o pixel tem todo o tempo de que precisa.
     ========================================================= */
  function enviarInscricao() {
    var item = CATALOGO[escolhido()];
    gravarLead(CONFIG.sheetBase + "?aba=" + item.aba, {
      nome: nomeInput.value.trim(),
      email: emailInput.value.trim(),
      telefone: telefoneInput.value.trim(),
      pagina_url: window.location.href,
      utm_source: utm("utm_source"),
      utm_medium: utm("utm_medium"),
      utm_campaign: utm("utm_campaign"),
      utm_content: utm("utm_content")
    });

    track("cadastro_material", { produto: item.nome, concurso: escolhido() });

    /* Dentro do submit, ainda no gesto do usuário: o navegador não barra. */
    baixarPDF("auto");
    mostrarConfirmacao();
  }

  /* =========================================================
     BARREIRA ÚNICA DE SUBMIT (§7.8)

     Captura no DOCUMENT, em fase de captura: roda SEMPRE antes de qualquer
     listener registrado no <form>, independente de quem registrou primeiro
     (a PixelX registra o dela de dentro de um start() async).

     É este bloco que decide quem vê o `submit`:
     · inválido → o evento morre aqui, a PixelX não vê nada e o Lead não sai
     · válido   → PROPAGA, e a regra do painel dispara o Lead

     O `preventDefault` impede a recarga da página, mas NÃO interrompe a
     propagação: a regra do painel continua recebendo o evento. Trocar por
     `stopImmediatePropagation` no caminho válido zeraria a conversão (§5).
     ========================================================= */
  document.addEventListener("submit", function (e) {
    if (!form || e.target !== form) return;

    e.preventDefault();                 // nunca recarregar a página

    if (!validate()) {
      e.stopImmediatePropagation();     // inválido → nenhum Lead
      return;
    }

    enviarInscricao();
  }, true);

  /* Limpa o erro assim que a pessoa começa a corrigir o campo. As chaves são
     os `name` canônicos, as mesmas que o validate() usa. */
  [["name", nomeInput], ["email", emailInput], ["phone", telefoneInput]]
    .forEach(function (par) {
      if (par[1]) par[1].addEventListener("input", function () { clearError(par[0]); });
    });

})();
