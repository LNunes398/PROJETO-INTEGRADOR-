# Sentinela — Sistema de Detecção de Intrusão (IDS)

Projeto integrador do curso Técnico em Informática — IFRN, Campus Ceará-Mirim — disciplina Programação para Internet.

## 1. O que é o sistema

O Sentinela é um painel web para acompanhar computadores de uma rede, registrar alertas de possíveis intrusões e mostrar tudo de forma organizada, com gráficos, histórico e notificações.

Ele é formado por três partes que trabalham juntas:

- **Painel PHP + MySQL** (pasta `php/`): o sistema completo, com login, cadastro de usuários, máquinas, locais, alertas e notificações, tudo gravado no banco.
- **Painel de demonstração** (`index.html`): uma versão só de tela, que guarda os dados no navegador e mostra gráficos ao vivo dos alertas enviados pelo simulador.
- **Programa local em Python** (`scanner/`): o **scanner**, que descobre IP, MAC e nome dos computadores da rede, e o **simulador de ataques**, uma tela didática para gerar alertas de teste.

## 2. Qual problema ele busca resolver

Em redes de escolas, laboratórios e pequenas empresas, quase ninguém acompanha o que acontece na rede. Um computador pode estar sofrendo um ataque, como um excesso de pedidos de conexão que nunca terminam (SYN Flood), e ninguém percebe até o serviço parar.

O Sentinela busca resolver isso de três formas:

- **Saber o que existe na rede:** o cadastro automático encontra os computadores e guarda IP, MAC, nome e local.
- **Perceber um ataque:** o painel mostra o ataque no momento em que ele chega, com o tipo, o computador atingido, a origem e a quantidade de pacotes.
- **Entender o que aconteceu:** cada alerta tem uma explicação do ataque, o comportamento normal comparado ao do ataque, e uma sugestão do que fazer.

Também serve para o aprendizado: o simulador permite ver como um ataque aparece no painel sem prejudicar ninguém.

## 3. Como ele funciona

1. **Scanner** (`scanner/scanner.py`): roda no computador, no endereço `http://127.0.0.1:8765`. Varre a rede por ping, lê IP, MAC, nome do computador e sistema operacional, e guarda contas, máquinas e alertas em arquivos locais (`scanner/dados.json` e `scanner/progresso.json`).
2. **Cadastro automático** (painel PHP, aba *Cadastro*): o navegador pede a lista ao scanner, e os computadores novos são gravados no MySQL. Quem já existe (mesmo MAC ou IP) é ignorado.
3. **Simulador** (`scanner/simulador.html`): o usuário escolhe os alvos, o número de pacotes e a porta, e simula um **SYN Flood**. A simulação é feita em duas etapas: primeiro aparece o resultado e nada é enviado; só depois de clicar em **Enviar ao Sentinela** os alertas são criados. **Nenhum ataque real é feito**: só um ping de teste sai pela rede.
4. **Painel:** o `index.html` recebe os alertas do simulador pelo scanner e os mostra nos gráficos e na aba Alertas. O painel PHP guarda os dados no MySQL e avisa todos os usuários por notificação a cada alteração.
5. **Alertas:** cada alerta pode ser aberto para ver os detalhes (PC atacante, máquina atacada e ataque), marcado como resolvido e exportado em CSV.

Cada pessoa tem a sua conta. Máquinas, alertas e locais são compartilhados entre todos os usuários.

> Observação: os alertas do simulador aparecem no painel de demonstração (`index.html`). O painel PHP usa o scanner para o cadastro automático de computadores.

## 4. Quais tecnologias foram utilizadas

| Parte | Tecnologia |
|---|---|
| Páginas e visual | HTML5 e CSS3 (`css/estilo.css`, tema escuro azul com verde neon) |
| Interação no navegador | JavaScript puro (`js/app.js` e `js/php.js`) |
| Gráficos | Chart.js, carregado por CDN, no painel PHP; gráficos próprios no `index.html` |
| Servidor | PHP 7.4 ou mais novo, com PDO |
| Banco de dados | MySQL (`sql/banco.sql`), com gatilho para notificar alertas novos |
| Segurança | Senhas com hash bcrypt, consultas com prepared statements, sessão PHP e token CSRF |
| Programa local | Python 3.8 ou mais novo, só com a biblioteca padrão |
| Inicialização | Arquivo `.bat` para Windows (`Sentinela_Rede.bat`) |

## 5. Como acessar e executar o projeto localmente

### Onde fica cada coisa

```
Sentinela/
├── Sentinela_Rede.bat       LIGA o scanner e o simulador (dois cliques)
├── index.html               painel de demonstração
├── README.md
├── css/estilo.css           visual de todas as telas
├── js/
│   ├── app.js               código do painel index.html
│   └── php.js               scripts das páginas PHP
├── php/                     sistema com banco de dados
│   ├── login.php            entrada do sistema
│   ├── cadastro.php         criar conta
│   ├── dashboard.php        painel com gráficos
│   ├── config/db.php        conexão com o MySQL
│   └── includes/            partes compartilhadas das páginas
├── sql/banco.sql            banco de dados completo (tabelas e gatilho)
└── scanner/
    ├── scanner.py           scanner, o programa local em Python
    └── simulador.html       tela do simulador de ataques
```

### Passo 1 — Ligar o scanner e o simulador (antes de usar o sistema)

> **O scanner e o simulador precisam estar ligados antes do uso.** Sem eles não há cadastro automático e o simulador não abre.

1. Instale o **Python 3.8+** em python.org, marcando **"Add Python to PATH"**.
2. Extraia o zip inteiro.
3. Dê dois cliques em **`Sentinela_Rede.bat`**, que fica na **raiz** da pasta `Sentinela/`.
4. Ele inicia o **scanner** (`scanner/scanner.py`) e abre o **simulador** (`scanner/simulador.html`) no navegador, em `http://127.0.0.1:8765/simulador`.
5. **Deixe a janela preta (CMD) aberta** durante todo o uso. Fechar a janela encerra o scanner.

### Passo 2 — Abrir o painel

**Painel de demonstração (sem banco):** abra o arquivo `index.html`, na raiz, no navegador. Clique em **Cadastre-se**, crie a sua conta e entre. Deixe a página aberta para receber os alertas do simulador.

**Sistema completo (com banco), em um computador com XAMPP ou WAMP:**

1. Inicie o **Apache** e o **MySQL**.
2. No phpMyAdmin (ou no MySQL Workbench), abra o arquivo **`sql/banco.sql`**. Antes de importar, ative o **bloco 1** do arquivo, que cria o banco `sentinela_ids`, apagando as linhas `/*` e `*/` em volta dele. O bloco 5 (opcional) traz máquinas e alertas de exemplo.
3. Abra **`php/config/db.php`**, troque `$AMBIENTE` para `'local'` e confira usuário e senha do MySQL. No XAMPP, o padrão costuma ser usuário `root` e senha em branco.
4. Copie a pasta `Sentinela/` inteira para dentro de `htdocs/`. Ou, com o PHP instalado, rode `php -S localhost:8000` dentro da pasta do projeto.
5. Acesse `http://localhost/Sentinela/php/login.php` (ou `http://localhost:8000/php/login.php`).
6. Clique em **Cadastre-se**, crie a sua conta e entre. Não existe usuário pronto.

**Na hospedagem:** mantenha `$AMBIENTE = 'hospedagem'` no `php/config/db.php` e coloque a senha do banco em `$DB_PASS`. No phpMyAdmin, importe o `sql/banco.sql` (aqui o bloco 1 continua desativado). Envie as pastas `css/`, `js/` e `php/` juntas e abra `php/login.php`.

### Passo 3 — Usar o simulador e o cadastro automático

- **Cadastro automático:** no painel PHP, abra **Cadastro**, escolha o local e clique em **Iniciar busca**. O navegador precisa conseguir acessar `127.0.0.1:8765`, então use o painel no mesmo computador em que o scanner está ligado.
- **Simulador:** em `http://127.0.0.1:8765/simulador`, marque os PCs-alvo (ou digite um IP), informe pacotes e porta, clique em **Simular ataque** e, no resultado, em **Enviar ao Sentinela** (ou **Cancelar**).

### Problemas comuns

- **O simulador não abre:** confirme que o zip foi extraído, que o Python está instalado com "Add Python to PATH" e que a janela do CMD continua aberta.
- **A porta 8765 está ocupada:** o `.bat` fecha sozinho uma cópia antiga do programa e inicia de novo.
- **O cadastro automático não acha computadores:** confirme que o `Sentinela_Rede.bat` está rodando e que você está na mesma rede dos computadores.
- **Erro de banco:** o arquivo `php/diagnostico.php` mostra o que está faltando na conexão.

## 6. Quem desenvolveu e quais são seus objetivos

**Desenvolvido por:** Ismael Levi Paulino da Silva, João Henrique Souza da Silva e Lucas da Silva Nunes.

**Professores:** Leo Moreira e Diogo Eugênio.

**Instituição:** IFRN — Instituto Federal do Rio Grande do Norte, Campus Ceará-Mirim. Curso Técnico em Informática, disciplina Programação para Internet.

**Objetivos do projeto:**

- Aplicar na prática o que foi estudado em programação para internet: HTML, CSS, JavaScript, PHP e MySQL.
- Construir um sistema completo, com login, banco de dados, notificações e boas práticas de segurança.
- Mostrar de forma didática como um ataque de rede aparece em um sistema de detecção.
- Oferecer uma ferramenta simples para acompanhar os computadores e os alertas de uma rede escolar.
