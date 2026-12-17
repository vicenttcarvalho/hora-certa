# Hora Certa — Calculadora de jornada

Página estática com foco em celular para calcular a saída e acompanhar o almoço em uma escala 5×2.

## Rodar localmente

Abra `index.html` no navegador ou, com Node.js instalado, execute nesta pasta:

```powershell
npx.cmd --yes http-server . -p 8000 -c-1
```

Acesse http://localhost:8000. Encerre o servidor com `Ctrl+C`.

## Como usar

Preencha **Seu horário de entrada hoje** para ver a saída automaticamente e **Seu horário de almoço hoje** para ver o retorno e o aviso. Os botões **Usar agora** preenchem a hora atual. As configurações ficam em um card recolhido por padrão.

Configuração inicial: entrada às 09:00, saída às 18:24, almoço de 60 minutos e tolerância de 10 minutos. O atraso soma à saída até o limite da tolerância:

| Entrada | Saída |
| --- | --- |
| 09:00 | 18:24 |
| 09:08 | 18:32 |
| 09:10 | 18:34 |
| 09:11 | 18:34 |
| 09:18 | 18:34 |
| 09:25 | 18:34 |

Uma entrada antecipada adianta a saída pelo mesmo número de minutos. A jornada padrão efetiva é `saída padrão − entrada prevista − duração do almoço`. O horário de início do almoço não muda a saída. A página trabalha com jornadas e intervalos que terminam no mesmo dia.

Os horários do dia ficam salvos neste navegador e são limpos na virada do dia. As configurações da jornada permanecem salvas. Se o armazenamento estiver indisponível, a calculadora continua funcionando na sessão.

## Avisos

Clique em **Ativar avisos de almoço e saída** e permita as notificações do navegador. Com almoço às 13:30 e duração de 60 minutos, o aviso ocorre às 14:29 e o retorno é às 14:30. O segundo aviso ocorre na saída calculada. Alterar um horário atualiza os avisos; o botão também permite desativá-los.

As notificações exigem suporte do navegador e HTTPS ou localhost. Se a permissão for recusada ou não houver suporte, os avisos aparecem dentro da página. Mantenha a página aberta: fechar a aba interrompe os avisos; suspensão da aba, bloqueio de tela e economia de bateria podem atrasá-los. Não há entrega em segundo plano garantida no celular. Horários já passados não são agendados para o dia seguinte.

## Publicar no GitHub Pages

1. Envie `index.html`, `app.js`, `sw.js` e `README.md` ao repositório. O `sw.js` permite exibir notificações nos navegadores móveis compatíveis; o agendamento continua dependendo da página aberta.
2. Em **Settings → Pages**, escolha **Deploy from a branch**.
3. Selecione a branch e a pasta que contém `index.html` (por exemplo, `main` e `/ (root)` se os arquivos estiverem na raiz).
4. Salve e abra o endereço HTTPS informado pelo GitHub Pages.

## Verificar os cálculos e avisos

```powershell
node tests/behavior.cjs
```
