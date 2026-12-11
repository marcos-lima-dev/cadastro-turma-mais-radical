# Cadastro de Alunos | Turma Mais Radical

Formulário em React + Vite para cadastrar alunos (pelos pais e responsáveis)
e voluntários/professores (por eles mesmos) da Turma Mais Radical e gerar a
lista de aniversariantes da turma. Visual jovem e despojado: fundo pêssego,
laranja vibrante (`#ff5722`), fonte Montserrat, balões e cartões estilo
adesivo. A imagem do topo é a ilustração "Amizade Radical em Cores"
enviada pelo MARCOS (jovens sorrindo da Turma Mais Radical), em versão
otimizada: WebP, 1600px de largura, ~151 KB
(`public/header-turma-mais-radical-amizade-1600.webp`), para não pesar o
carregamento.

## Backend na Vercel (grátis) — como as funções funcionam de verdade

O site já não usa `localStorage`: os cadastros vivem na planilha do Google
**"Aniversariantes - Turma Mais Radical"** e passam pelas Vercel Functions
em `api/` (Node, sem dependência nova — a autenticação com o Google é feita
com JWT assinado com `node:crypto`). O plano **Hobby da Vercel é gratuito**
e inclui as funções (1 milhão de chamadas/mês); a API do Google Sheets
também é gratuita. Não há banco de dados pago nem outro serviço: a planilha
é o banco de dados.

### Rotas da API

| Rota | Método | Quem pode usar | O que faz |
| --- | --- | --- | --- |
| `/api/registrations` | GET | Qualquer pessoa | Lista pública: **só** nome, data de aniversário e tipo (nunca WhatsApp, CEP ou endereço) |
| `/api/registrations` | POST | Qualquer pessoa | Cria um cadastro, com a mesma validação do formulário no servidor (nomes, data real e não futura, aluno com ano ≥ 1996, WhatsApp com DDD, CEP, endereço obrigatório, duplicata bloqueada). Grava uma linha na planilha |
| `/api/registrations/:id` | PUT / DELETE | Só admin logado | Edita / remove a linha da planilha (`:id` é o número da linha) |
| `/api/admin/registrations` | GET | Só admin logado | Lista completa, com WhatsApp, CEP e endereço |
| `/api/admin/login` | POST | Marcos e Lourdes | Login com e-mail + senha; devolve um token de sessão (12h) |

Se o backend falhar (por exemplo, sem as variáveis de ambiente), a API
responde com erro claro (503) e o formulário **mostra o erro e não diz que
o cadastro foi salvo**.

### Variáveis de ambiente na Vercel (nenhuma vai para o repositório)

| Variável | Para que serve |
| --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | E-mail da conta de serviço do Google (ex.: `cadastro-turma@projeto.iam.gserviceaccount.com`) |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Chave privada da conta de serviço (o conteúdo do `.json`, com os `\n` no lugar das quebras de linha) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Alternativa às duas acima: o JSON inteiro da conta de serviço, numa só variável |
| `ADMIN_PASSWORD_HASH_MARCOS` | Hash da senha do Marcos (formato `pbkdf2:100000:<salt>:<hash>`) |
| `ADMIN_PASSWORD_HASH_LOURDES` | Hash da senha da Lourdes (mesmo formato) |
| `SESSION_SECRET` | Segredo comprido e aleatório para assinar os tokens de sessão (gere com `openssl rand -hex 32`) |

### Configuração passo a passo (o que ainda falta fazer)

1. **Criar a conta de serviço no Google Cloud (grátis):**
   - Abra [Google Cloud Console](https://console.cloud.google.com/) com a conta
     `aniversariantesradicalmais@gmail.com` e crie (ou escolha) um projeto.
   - Em **APIs e serviços → Biblioteca**, ative a **Google Sheets API**.
   - Em **APIs e serviços → Credenciais → Criar credenciais → Conta de serviço**,
     crie uma conta (nome ex.: `cadastro-turma-mais-radical`).
   - Abra a conta de serviço → **Chaves → Adicionar chave → Criar nova chave →
     JSON**. Baixe o arquivo `.json` (guarde-o com cuidado: ele é um segredo).
2. **Partilhar a planilha com a conta de serviço:** abra a planilha
   [Aniversariantes - Turma Mais Radical](https://docs.google.com/spreadsheets/d/1tCYFeOmudsRTicGDeeTGI4NusEC91F8ifvraQkbRLWc/edit),
   clique em **Partilhar** e adicione o e-mail da conta de serviço
   (o `client_email` do JSON) como **Editor**.
3. **Definir as senhas dos administradores (cada um define a sua):** no seu
   computador, rode `node scripts/generate-admin-hash.js`, digite a senha
   (mínimo 8 caracteres, não aparece na tela) e copie a linha gerada.
   **Nunca cole a senha nem o hash no GitHub ou no chat.**
4. **Colocar as variáveis na Vercel:** no painel do projeto, **Settings →
   Environment Variables**, adicione as variáveis da tabela acima (para
   `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, cole a chave com os `\n`; ou use
   `GOOGLE_SERVICE_ACCOUNT_JSON` com o JSON inteiro). Depois faça **redeploy**
   (Deployments → ⋯ → Redeploy), porque as funções só leem as variáveis no
   deploy.
5. **Testar:** abra o site, cadastre uma pessoa e confira se a linha aparece
   na planilha; entre como admin e confira se Editar/Remover funcionam.

> **Atenção:** sem as variáveis de ambiente, o site abre, mas a lista fica
> vazia e o cadastro mostra erro claro — nada é salvo em silêncio e nada é
> inventado. Isso é de propósito: é melhor o erro aparecer do que um cadastro
> sumir.

## Campos

No começo do formulário, pergunta-se **"Quem está sendo cadastrado?"**:

### Aluno (cadastro feito pelos pais/responsáveis)

| Campo | Obrigatório |
| --- | --- |
| Nome completo do aluno | Sim |
| Data de aniversário do aluno (dd/mm/aaaa) | Sim |
| WhatsApp do aluno (DDD + 9 dígitos) | Sim |
| WhatsApp do responsável principal (DDD + 9 dígitos) | Sim |
| Nome completo do pai | Não |
| Nome completo da mãe | Não |
| Nome completo do responsável principal | Sim |
| Parentesco do responsável (Pai, Mãe, Avó, Avô, Tia, Tio, Irmã, Irmão, Outro) | Sim |
| CEP (00000-000) | Sim |
| Endereço: rua/avenida, número, bairro e cidade | Sim |

O responsável nem sempre é pai ou mãe — pode ser avó, avô, tia, tio, irmã,
irmão ou outro.

### Voluntário / Professor (cadastro feito por ele mesmo)

| Campo | Obrigatório |
| --- | --- |
| Nome completo | Sim |
| Data de aniversário (dd/mm/aaaa) | Sim |
| WhatsApp próprio (DDD + 9 dígitos) | Sim |
| CEP (00000-000) | Sim |
| Endereço: rua/avenida, número, bairro e cidade | Sim |

Voluntários não preenchem pai, mãe, responsável principal nem parentesco.
Na lista por mês e na faixa **Próximos aniversários**, eles aparecem com o
selo **"Voluntário / Professor"**, só com nome e data (dia/mês) — a idade
dos voluntários não é mostrada em lugar nenhum. Alunos mostram a idade
normalmente.

## Área do administrador (editar e remover)

O formulário público só permite **cadastrar e ver a lista**. Os botões
**Editar** e **Remover** não aparecem para visitantes — só para um
administrador logado.

- No rodapé há o link discreto **"Área do administrador"**, que abre o
  login (e rola a página até ele).
- Só entram dois administradores, cada um com login individual:
  - Marcos — desousalimaoficial@gmail.com
  - Lourdes — lourdesfotocartoriobeta@gmail.com
- Cada um define a própria senha gerando o hash com
  `node scripts/generate-admin-hash.js` e colocando-o na variável de
  ambiente correspondente na Vercel (`ADMIN_PASSWORD_HASH_MARCOS` ou
  `ADMIN_PASSWORD_HASH_LOURDES`). A senha é verificada **no servidor**,
  contra o hash — nunca em texto claro e nunca no código. Não há
  recuperação de senha: se esquecer, gere um novo hash e troque a variável
  na Vercel, depois faça redeploy.
- A sessão de administrador dura 12 horas e tem botão **"Sair"**.
- WhatsApp, CEP e endereço só aparecem na lista para o administrador
  logado — a lista pública nunca recebe esses campos, nem do servidor.

## Validação

- **Nomes (aluno, responsável principal e voluntário):** nome + sobrenome, só letras,
  acentos, espaço, apóstrofo ou hífen, de 3 a 120 caracteres. Não aceita
  `Ana`, `123` ou `!!!`.
- **Pai / mãe:** opcionais, mas quando preenchidos seguem a mesma regra de
  nome.
- **WhatsApp (aluno, responsável e voluntário):** obrigatório, máscara
  `(21) 99999-9999`, com DDD válido (11 a 99) e 9 dígitos de celular.
  Sem WhatsApp válido, o formulário não envia.
- **CEP:** obrigatório, máscara `00000-000`, 8 dígitos.
- **Endereço:** obrigatório — rua/avenida, número, bairro e cidade, cada
  um com mensagem de erro própria quando vazio.
- **Data de aniversário:** máscara `dd/mm/aaaa`, com checagem de data real
  (rejeita 31/02 e 29/02 em ano não bissexto), rejeita datas futuras. Para
  alunos, exige ano de 1996 em diante (janela de 30 anos); essa janela **não**
  se aplica a voluntários, que são adultos (aceita ano de 1900 em diante).
- **Duplicata:** bloqueia a mesma pessoa (sem diferenciar maiúscula/minúscula
  nem acento) com a mesma data. Editar o próprio registro não dispara o
  bloqueio.
- **Aviso de incoerência (não bloqueia, em âmbar):** se o parentesco for
  Pai/Mãe e o nome do responsável for diferente do nome do pai/mãe
  informado, aparece um aviso, mas ainda dá para salvar.

## Funcionalidades

- Painel **Próximos aniversários** com só os 5 mais próximos (ordem de
  proximidade, com virada do ano); quem faz aniversário hoje ganha o selo
  verde "Hoje". O botão **Ver agenda completa** abre todos os próximos
  aniversários na mesma ordem. Alunos mostram também quantos anos fazem,
  voluntários não mostram a idade.
- **Lista de aniversariantes** organizada por mês, com busca pelo nome
  (sem diferenciar maiúscula/minúscula, resultado ao vivo), filtros por
  mês (Todos + Jan–Dez, combináveis com a busca), contagem de
  aniversariantes encontrados e paginação de 10 por página (anterior,
  próxima e números; volta para a página 1 ao mudar busca ou filtro).
  Alunos e voluntários/professores (estes só com o selo "Voluntário /
  Professor", sem idade).
- Indicadores com dados reais: **Alunos cadastrados** (só alunos, sem
  voluntários) e **Aniversariantes este mês**.
- Editar (formulário pré-preenchido, com Salvar alterações / Cancelar) e
  remover com confirmação — **só para administradores logados** (ver
  "Área do administrador" acima). Visitantes não veem esses botões.
- A lista começa vazia se a planilha estiver vazia; cada cadastro novo
  aparece na planilha e na lista em qualquer aparelho.

## Rodar localmente

```bash
npm install
npm run dev
```

Abra o endereço mostrado no terminal (geralmente http://localhost:5173).

> O `npm run dev` / `vite preview` serve só o frontend: as rotas `/api/*`
> não funcionam localmente sem a Vercel — para testar as funções, use
> `vercel dev` (com as variáveis de ambiente num `.env.local`, que nunca
> vai para o GitHub) ou o deploy da Vercel.

Para gerar a versão de produção:

```bash
npm run build
npm run preview
```

## Deploy na Vercel

1. Suba este projeto para um repositório no GitHub (por exemplo,
   `cadastro-turma-mais-radical`).
2. Na Vercel, clique em **Add New → Project** e importe o repositório.
3. Framework Preset: **Vite**.
4. Build Command: `npm run build`.
5. Output Directory: `dist`.
6. **Configure as variáveis de ambiente** da secção "Backend na Vercel"
   (Settings → Environment Variables) — sem elas, o site abre mas o
   cadastro não funciona.
7. Clique em **Deploy**.

O arquivo `vercel.json` já deixa esses valores registrados. As funções em
`api/` são publicadas automaticamente pela Vercel como Serverless Functions.

## Estrutura

```
cadastro-turma-mais-radical/
├── index.html
├── package.json
├── vercel.json
├── vite.config.js
├── README.md
├── api/
│   ├── _lib/
│   │   ├── sheets.js      # conta de serviço, planilha, sessão de admin
│   │   └── validate.js    # validação server-side dos cadastros
│   ├── registrations.js            # GET público / POST criar
│   ├── registrations/[id].js       # PUT / DELETE (só admin)
│   └── admin/
│       ├── login.js                # POST login de admin
│       └── registrations.js        # GET lista completa (só admin)
├── scripts/
│   └── generate-admin-hash.js      # gera o hash da senha do admin
├── public/
│   └── header-turma-mais-radical-amizade-1600.webp
└── src/
    ├── main.jsx
    ├── App.jsx
    └── styles.css
```
