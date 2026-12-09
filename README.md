# Vade-Mecum 2026 — PMPE, PCPE e PPPE, material gratuito do CPPEM

Página curta de cadastro: título, uma linha de chamada e o formulário,
numa coluna só. A pessoa **escolhe** o Vade-Mecum (Polícia Militar, Civil ou
Penal), preenche os dados e recebe o PDF **na hora**. Sem animação de
entrada e sem seções extras, de propósito.

```
escolhe PM / PC / PP → abrem os campos de dados
submit → valida → dispara o Lead (painel) → baixa o PDF
       → troca o cartão → grava na planilha (em paralelo, keepalive)
```

## Os três PDFs

| Escolha | Arquivo em `public/` | Salvo como | Aba da planilha |
|---|---|---|---|
| PM | `vade-mecum-pmpe-2026.pdf` | `Vade-Mecum PMPE 2026 - CPPEM.pdf` | `VADEMECUM_PMPE` |
| PC | `vade-mecum-pcpe-2026.pdf` | `Vade-Mecum PCPE 2026 - CPPEM.pdf` | `VADEMECUM_PCPE` |
| PP | `vade-mecum-pppe-2026.pdf` | `Vade-Mecum PPPE 2026 - CPPEM.pdf` | `VADEMECUM_PPPE` |

Tudo isso mora no `CATALOGO` do `script.js`. O caminho e o nome do arquivo
se repetem no `vercel.json` (que força o download em vez de abrir no
navegador): trocou um, troque o outro. Se um PDF for atualizado, mude o nome
do arquivo (ex.: `-v2`) para furar o cache.

## A escolha

O passo 1 do cartão são três opções (rádios `name="concurso"`). Os campos de
dados ficam recolhidos até a escolha; sem JS eles aparecem normalmente.
Enviar sem escolher mostra o erro no passo 1 e não dispara Lead.

## Arquivos

```
index.html   a página
styles.css   sistema visual (Oxanium + Rajdhani, ouro sobre preto)
script.js    CONFIG, validação, tracking, envio e entrega do PDF
vercel.json  cleanUrls + cache; força o PDF a baixar em vez de abrir
public/      logo, favicons e os três PDFs
```

## Download instantâneo

O download dispara **dentro do submit**, sem esperar a resposta da
planilha. Ainda é o gesto do usuário, e é isso que impede o navegador de
bloquear o download. A gravação na planilha corre em paralelo com
`keepalive: true` — termina mesmo se a pessoa fechar a aba logo depois — e
tenta de novo uma vez se a rede falhar.

O cartão de confirmação traz o botão **Baixar novamente** para quem não viu
o arquivo aparecer.

## Onde caem os leads

No mesmo Apps Script das outras landings do CPPEM, uma aba por Vade-Mecum
(tabela acima, criadas automaticamente). O POST vai com `mode: "no-cors"`
— a resposta fica invisível de propósito, porque o Apps Script não devolve
cabeçalho CORS. **Quem confirma a gravação é a planilha**, não o console.

Campos gravados: nome, email, telefone, pagina_url e as quatro UTMs
(guardadas em `sessionStorage` no primeiro acesso).

## Tracking — Modelo A (o painel dispara)

Contrato de `../operacao-alvorada/TRACKING.md`, nomenclatura canônica da
§6.0. **Esses nomes não são estilo, são o vínculo**: trocar um faz o Lead não
chegar ao Meta.

| Elemento | Atributo | Valor |
|---|---|---|
| `<form>` | `id` | `IPEyzyfmJhKQEYIXAlZH` |
| `<form>` | `name` | `lead_form` |
| nome | `id` / `name` | `lead_name` / `name` |
| e-mail | `id` / `name` | `lead_email` / `email` |
| telefone | `id` / `name` / `class` | `lead_phone` / `phone` / `pxa_mask_phone` |
| botão | `id` / `type` | `lead_submit` / `submit` |
| spans de erro | `data-error-for` | `name`, `email`, `phone` |

Quem dispara o Lead é a regra do painel, no `submit`, vinculada ao id do
`<form>`. A barreira de submit **propaga** quando os dados são válidos. Este
site **não tem emissor próprio**: nada de `fbq`, push de Lead ou
`send_event` manual. Não cadastre `lead_submit` como conversão por clique
(Lead duplicado).

Eventos no dataLayer: `escolha_vade_mecum` (com `concurso`),
`cadastro_material` e `download_material` (com `concurso` e `origem`: auto
ou botao).

## Validação

- **Concurso**: uma das três opções.
- **Nome**: nome **e** sobrenome.
- **E-mail**: formato.
- **WhatsApp**: 11 dígitos com o 9 na frente. A máscara própria só entra se
  a da PixelX não estiver ativa.
