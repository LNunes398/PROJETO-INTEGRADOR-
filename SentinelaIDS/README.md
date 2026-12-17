# Sentinela — Sistema de Detecção de Intrusão (IDS)

Projeto integrador — IFRN Campus Ceará-Mirim, Técnico em Informática,
disciplina Programação para Internet.

## Estrutura do projeto

Cada pasta tem um tipo de arquivo só:

```
Sentinela/
├── index.html           painel de demonstração (abre direto no navegador)
├── Sentinela_Rede.bat   liga o programa local: IP, rede, scanner e simulador
├── README.md
├── css/
│   └── estilo.css       todo o visual (painel e páginas PHP)
├── js/
│   ├── app.js           código do painel do index.html
│   └── php.js           scripts das páginas PHP (cada bloco só roda na sua página)
├── php/                 só PHP: páginas, includes/ e config/db.php
├── sql/                 schema.sql, schema_hospedagem.sql, migracao.sql, gatilho_alertas_opcional.sql
└── scanner/
    ├── scanner.py       programa local em Python (arquivo único)
    └── simulador.html   tela do simulador de ataques
```

- **Sentinela_Rede.bat** — dê dois cliques. Mostra o seu IP e a rede, faz a
  varredura dos PCs, recebe os alertas do simulador e abre o simulador no
  navegador. Precisa do Python 3.8+ ("Add Python to PATH").
- **index.html** — versão só-front-end do painel (dados só na memória do
  navegador). Mantenha as pastas `css/` e `js/` ao lado dele.
- **php/** — backend real em PHP + MySQL. Ele usa o `css/` e o `js/` da raiz,
  então a pasta do projeto deve ficar inteira (veja "Backend PHP").
- **sql/** — desenho do banco (`schema.sql`, pronto para o MySQL Workbench) e
  scripts de atualização.

## Como usar (versão front-end, index.html)

Abra `index.html` e clique em **Cadastre-se** para criar a sua conta: depois do
cadastro você volta para a tela de login e entra com a conta nova. Não existe usuário pré-cadastrado
(o antigo `root` / `1234` foi removido). As contas ficam salvas no navegador.

- **Painel** — visão geral: máquinas ativas, alertas abertos, total de
  alertas, gráficos de eventos ao longo do tempo e por tipo, e os últimos
  alertas.
- **Máquinas** — ative (manualmente ou detectando o computador atual, com
  permissão), edite ou remova máquinas. Cada uma tem um local (Lab de
  Redes, TI, Secretaria, etc.) e pode ser buscada/filtrada.
- **Alertas** — histórico completo, com busca, filtro por status
  (aberto/resolvido) e exportação para CSV.
- **Sobre** — dados do projeto e dos autores.

### Detecção automática de máquina

Por segurança do navegador, não é possível ler o endereço MAC nem o IP da
rede local (192.168.x.x) automaticamente — isso vale para qualquer site,
não é uma limitação do projeto. A detecção automática traz o que o
navegador permite (sistema operacional, IP público) e você completa o
resto manualmente.

### Banco de dados

O `index.html` (versão front-end) guarda os dados só na memória do
navegador (enquanto a aba está aberta). Quem guarda os dados de verdade,
em MySQL, é o backend em **php/** — descrito abaixo.

## Backend PHP (php/)

Painel de verdade, com login, cadastro de usuário, painel com gráficos,
máquinas, alertas e locais gravados no MySQL — pronto pra rodar em
qualquer XAMPP/WAMP/servidor PHP.

### Como rodar

1. Suba o MySQL e importe o `sql/schema.sql` (cria o banco `sentinela_ids`
   com algumas máquinas e alertas de exemplo — **não há usuário pronto**).
   - **Pelo MySQL Workbench**: File > Open SQL Script... > selecione o
     arquivo > execute o script inteiro (ícone de raio). O Workbench já
     cuida da codificação de acentos automaticamente.
   - **Pelo terminal**: use
     `mysql --default-character-set=utf8mb4 -u root -p < schema.sql`
     — o `--default-character-set=utf8mb4` evita que acentos (ç, ã, é...)
     sejam salvos errados, caso o cliente `mysql` da sua máquina use um
     charset padrão diferente.
2. Abra `php/config/db.php` e confira `host`/`usuário`/`senha` do seu
   MySQL (no XAMPP/WAMP o padrão já costuma funcionar: usuário `root`,
   senha em branco).
3. Coloque a pasta do projeto inteira (com `css/`, `js/` e `php/`) para ser
   servida por um servidor PHP:
   - **XAMPP/WAMP**: copie a pasta `Sentinela/` para dentro de `htdocs/` e
     acesse `http://localhost/Sentinela/php/`.
   - **Ou, rapidinho, pelo terminal** (com o PHP instalado), dentro da pasta
     do projeto: `php -S localhost:8000` e acesse `http://localhost:8000/php/`.
4. Abra `cadastro.php` e crie a **sua conta** (nome, sobrenome, usuário,
   e-mail e senha): ao terminar o cadastro você volta para a tela de login. Não
   existe mais o usuário `root`: cada pessoa tem a sua conta e entra com
   usuário **ou** e-mail. Se você já tinha o banco da versão
   anterior, veja o bloco **MIGRAÇÃO** no final do `sql/schema.sql`.

### Páginas

| Arquivo | Função |
|---|---|
| `login.php` | autenticação |
| `cadastro.php` | criar a sua conta (nome, usuário, e-mail, senha) |
| `logout.php` | encerrar sessão |
| `dashboard.php` | painel — estatísticas, gráficos (alertas por dia e por tipo) e últimos alertas |
| `maquinas.php` / `maquina_form.php` / `maquina_excluir.php` | listar, ativar/editar e remover máquinas |
| `alertas.php` / `alerta_status.php` / `alertas_exportar.php` | listar, buscar, filtrar, marcar como resolvido e exportar CSV |
| `locais.php` / `local_form.php` / `local_excluir.php` | listar, criar, editar e remover locais/setores |
| `usuarios.php` | menu **Usuários**: a pessoa escolhe **Visualizar**, **Editar** ou **Excluir conta**. Visualizar mostra os dados sem permitir alteração; Editar abre o formulário (ID do usuário, nome, sobrenome, e-mail, nova senha); Excluir pede confirmação com a senha. Sempre mostra a mensagem de segurança |
| `notificacoes.php` / `notificacao_acao.php` / `notificacoes_contagem.php` | central de notificações: lista, marcar como lida, apagar; e o endpoint JSON que atualiza o contador a cada 15 s |
| `sobre.php` | dados do projeto |

Os gráficos do painel usam [Chart.js](https://www.chartjs.org/) (via CDN)
com os dados vindos direto do banco (contagem de alertas nos últimos 7
dias e por tipo de evento).

Todas as consultas usam **PDO com prepared statements** (proteção contra
SQL injection) e as senhas são guardadas com **hash bcrypt**
(`password_hash`/`password_verify`).


## Visual (tema HUD azul + verde neon)

O estilo fica todo em `css/estilo.css` (um arquivo só, em seções: base, navegação, painel, componentes, tema, conta, ataques, cadastro e hud, o tema azul com verde neon), usado pelo `index.html` e pelas páginas PHP. Principais pontos:

- **Tema escuro** com brilho laranja no topo, grade sutil e destaques em serifa.
- Cores centralizadas em variáveis CSS (`--accent`, `--surface`, `--border`...);
  trocar a cor da marca é mudar uma linha.
- Os gráficos (Chart.js) leem essas variáveis, então acompanham o tema.
- Navbar translúcida com marca, indicador "ao vivo", cards com elevação,
  tabelas, badges, modais e toasts refinados, e animações discretas
  (desativadas para quem prefere menos movimento).
- Layout responsivo para tablet e celular.


## Contas e notificações (como funciona)

- **Cada pessoa tem a sua conta.** Os dados do sistema (máquinas, alertas
  e locais) ficam no banco e são **compartilhados**: todos veem e alteram
  o mesmo conjunto.
- **Toda alteração gera notificação para todos os usuários**: máquina
  ativada/editada/removida, alerta resolvido/reaberto, local criado/
  renomeado/removido, conta criada ou removida e dados de conta
  atualizados. Cada usuário recebe a sua própria cópia (tabela
  `notifications`), então ler ou apagar a sua não afeta a dos outros.
- **Alertas novos do sensor** inseridos direto na tabela `alerts` também
  notificam todos, por meio do gatilho `trg_alerts_notificar` do banco.
- **Ciclo de vida:** a notificação aparece como *não lida* (contador na
  barra de navegação e aviso no painel) → o usuário a abre e marca como
  *lida* → só então aparece o botão **Apagar**, que remove de forma
  permanente. Uma notificação não lida não pode ser apagada.
- **Excluir a conta** apaga o acesso e as notificações da pessoa; as
  notificações que ela causou para os outros continuam, com o nome dela.
- Formulários que alteram dados da conta e das notificações usam token
  CSRF, e as senhas ficam salvas como hash (`password_hash`).

> O `index.html` é a demonstração visual: tem o mesmo fluxo de contas
> (cadastro que volta para o login; tela **Usuários** com escolha entre
> visualizar, editar ou excluir a própria conta, sempre com a mensagem de segurança), mas guarda as contas só no
> navegador (localStorage, senha em hash) e **não** usa o banco. Para dados
> compartilhados entre usuários e notificações, use a versão em `php/`.


## Novidades (ataques, hostname e login)

- **Tabela de alertas**: a coluna passou a se chamar **Ataque** (nome do ataque) e a contagem de SYN ficou em **Pacotes**.
- **Modal de detalhes do alerta**: mostra o **ataque detectado** e tem o botão **Entender este ataque**, com o que é, o comportamento normal (SYN, SYN-ACK, ACK) x o do ataque (SYN, SYN, SYN...) e o que foi encontrado naquele caso.
- **Guia de ataques**: botão na tela de Alertas que explica todos os tipos de ataque.
- **Máquinas**: agora guardam **IP, MAC e Hostname**. Na versão PHP o botão *Detectar este computador* usa o servidor (IP, hostname por DNS reverso e MAC pela tabela ARP, que só existe para computadores da mesma rede local). Na versão `index.html`, o navegador não lê MAC nem hostname: o IP local só vem em alguns navegadores e o resto é preenchido manualmente.
- **Cadastro**: depois de criar a conta, a pessoa vai para a **tela de login**.
- Banco já existente: rode `ALTER TABLE machines ADD COLUMN hostname VARCHAR(255) NULL AFTER ip;`.


## Cadastro automático de computadores

Aba **Cadastro** (`php/cadastro_maquinas.php`): manual (`maquina_form.php`) ou automático.

1. No computador da rede, execute `Sentinela_Rede.bat` (Python 3.8+). Não abre página: só responde em `http://127.0.0.1:8765`.
2. Em **Cadastro → Cadastro automático**, escolha o local (ou deixe "Não definido") e clique em **Iniciar busca**.
3. Computadores novos entram na tabela `machines`; quem já existe (mesmo MAC ou IP) é ignorado.
4. **Busca contínua** repete a varredura no intervalo escolhido enquanto a página estiver aberta.

Sem local escolhido, o computador fica como pendente (`location_id = NULL`). O navegador precisa alcançar `127.0.0.1:8765`.

## Organização do código

- `scanner/scanner.py`: arquivo único, dividido em seções (configuração, estado, rede, varredura, comandos, ponte, simulador, servidor).
- `js/php.js`: scripts de todas as páginas PHP. `php/includes/`: `cadastro_lista.php` e `usuarios_acoes.php` guardam a lógica separada da tela.

## Simulador de ataques

**Sentinela_Rede.bat** (na raiz): dê dois cliques. Ele liga o programa do Sentinela (precisa do Python) e abre uma tela simples no navegador (`http://127.0.0.1:8765/simulador`). Didático: nenhum ataque real é feito. Não pede usuário nem senha.

Na tela:
0. **PC virtual:** no topo aparece o PC que faz o ataque simulado, com ícone, **nome, IP, MAC e versão** do sistema (o IP, o MAC e a versão são lidos do computador onde o programa está rodando).
1. **Alvo:** aparecem todos os PCs cadastrados no Sentinela IDS. Marque os PCs (ou "Marcar todos") e/ou digite um IP. O botão **Recarregar** atualiza a lista na hora e ela também atualiza sozinha a cada 10 segundos (o contador aparece no botão).
2. **Ataque:** SYN Flood, com pacotes e porta (padrão 1000 e 80). Clique em **Simular ataque**.
3. **Resultado:** abre uma tela com o resultado (alvos, ping, respostas simuladas). Nada foi enviado ainda.
   - **Enviar ao Sentinela:** cria os alertas na aba **Alertas** do painel, com detalhes (local do PC, respostas simuladas, sem resposta, teste de ping).
   - **Cancelar:** fecha a tela e descarta tudo, sem nenhuma alteração no Sentinela.

**Detalhar ataque (aba Alertas):** cada alerta tem o botão **Detalhar ataque**. Ele abre uma tela com os dados do **PC virtual** (atacante: nome, IP, MAC, versão), da **máquina atacada** (nome, IP, MAC, hostname, sistema, local e porta) e do **ataque** (horário, pacotes, respostas simuladas, ping, status e a explicação do ataque). Clicar na linha continua abrindo os detalhes de antes. Alertas antigos, criados antes do PC virtual, mostram "—" nos campos que não existiam.

Os PCs mostrados são os da conta que entrou por último no painel `index.html` (deixe o painel aberto) e ficam salvos em `scanner/dados.json`, só neste computador. Pode abrir o painel antes ou depois do simulador: ele conecta sozinho. Um IP digitado que não esteja cadastrado também gera alerta (com o IP como nome).

Marque "Só enviar ao Sentinela os PCs que responderem ao ping" se quiser ignorar quem não responde (o Windows costuma bloquear ping).

Se o simulador não abrir: confirme que o zip foi extraído, que o Python está instalado ("Add Python to PATH") e que a janela do CMD ficou aberta. O `.bat` fecha sozinho uma cópia antiga do programa que tenha ficado aberta.

## Gráficos do painel

Desenhados pelo próprio painel (sem internet):
- **Eventos ao longo do tempo:** linha contínua em zero que anda ao vivo (a cada segundo). Cada evento faz a linha subir na hora; verde quando está normal e vermelho vibrante no ataque. Embaixo aparece só o horário atual; cada ataque mantém o seu horário preso no pico, até sair da janela. Acima do gráfico, o status mostra "Tráfego normal" ou "ATAQUE DETECTADO". Clique em um pico para ver a frequência, o tipo de ataque e os pacotes. Para mudar a janela (padrão 120 s), o tamanho de cada ponto ou a cor do ataque, edite as constantes `GRAF_*` no começo da seção de gráficos em `js/app.js`.
- **Tipos de evento:** pizza com a legenda e a quantidade de cada tipo.

O painel não gera alertas automáticos: a aba Alertas, os gráficos e os números mostram apenas o que vem do simulador em CMD.


## Conexão com o banco na hospedagem

- Arquivo de conexão: `php/config/db.php`. No topo, `$AMBIENTE = 'hospedagem'` usa o MySQL da hospedagem (host `piprojeto5.mysql.dbaas.com.br`, banco e usuário `piprojeto5`); troque para `'local'` para usar o XAMPP. **Coloque a senha do banco em `$DB_PASS`** (bloco da hospedagem).
- No phpMyAdmin, clique no banco `piprojeto5` > aba **Importar** > envie `sql/schema_hospedagem.sql` (cria as tabelas, sem dados de exemplo). Depois, se a hospedagem permitir, importe também `sql/gatilho_alertas_opcional.sql`.
- Envie as pastas `css/`, `js/` e `php/` (juntas, na mesma pasta do site) e abra `php/login.php`.
- Requisito: PHP 7.4 ou mais novo (o phpMyAdmin da hospedagem mostrou PHP 5.6; troque a versão no painel) com a extensão `pdo_mysql`.
