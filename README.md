# Cadastro — Pais e Responsáveis | Turma Mais Radical

Formulário em React + Vite para cadastrar alunos (pelos pais e responsáveis)
e voluntários/professores (por eles mesmos) da Turma Mais Radical e gerar a
lista de aniversariantes da turma. Visual jovem e despojado: fundo pêssego,
laranja vibrante (`#ff5722`), fonte Montserrat, balões e cartões estilo
adesivo. A imagem do topo é a ilustração enviada pelo MARCOS (seis jovens
sorrindo com estrelas coloridas), em versão otimizada: WebP, 1600px de
largura, ~137 KB (`public/header-turma-mais-radical-1600.webp`), para não
pesar o carregamento.

> **Versão standalone:** os cadastros ficam salvos no navegador
> (`localStorage`). A versão original feita no Muse usa um banco no servidor;
> esta versão é a mesma experiência, pronta para GitHub + Vercel, sem
> backend. No futuro, o `localStorage` pode ser substituído por uma API /
> banco de dados sem mudar os campos nem a validação.

## Campos

No começo do formulário, pergunta-se **"Quem está se cadastrando?"**:

### Aluno (cadastro feito pelos pais/responsáveis)

| Campo | Obrigatório |
| --- | --- |
| Nome completo do aluno | Sim |
| Data de aniversário do aluno (dd/mm/aaaa) | Sim |
| Nome completo do pai | Não |
| Nome completo da mãe | Não |
| Nome completo do responsável principal | Sim |
| Parentesco do responsável (Pai, Mãe, Avó, Avô, Tia, Tio, Irmã, Irmão, Outro) | Sim |

O responsável nem sempre é pai ou mãe — pode ser avó, avô, tia, tio, irmã,
irmão ou outro.

### Voluntário / Professor (cadastro feito por ele mesmo)

| Campo | Obrigatório |
| --- | --- |
| Nome completo | Sim |
| Data de aniversário (dd/mm/aaaa) | Sim |

Voluntários não preenchem pai, mãe, responsável principal nem parentesco.
Na lista por mês e na faixa **Próximos aniversários**, eles aparecem com o
selo **"Voluntário / Professor"**, só com nome e data (dia/mês) — a idade
dos voluntários não é mostrada em lugar nenhum. Alunos mostram a idade
normalmente.

## Validação

- **Nomes (aluno, responsável principal e voluntário):** nome + sobrenome, só letras,
  acentos, espaço, apóstrofo ou hífen, de 3 a 120 caracteres. Não aceita
  `Ana`, `123` ou `!!!`.
- **Pai / mãe:** opcionais, mas quando preenchidos seguem a mesma regra de
  nome.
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

- Lista de aniversariantes na mesma página, organizada por mês, com alunos
  e voluntários/professores (estes só com o selo "Voluntário / Professor",
  sem idade).
- Faixa **Próximos aniversários** com quantos dias faltam; alunos mostram
  também quantos anos fazem, voluntários não mostram a idade.
- Busca pelo nome.
- Editar (formulário pré-preenchido, com Salvar alterações / Cancelar) e
  remover com confirmação.
- A lista começa vazia.

## Rodar localmente

```bash
npm install
npm run dev
```

Abra o endereço mostrado no terminal (geralmente http://localhost:5173).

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
6. Clique em **Deploy**.

O arquivo `vercel.json` já deixa esses valores registrados. Não há variável
de ambiente nem segredo para configurar — não há senha, token ou dado
pessoal neste repositório.

## Estrutura

```
cadastro-turma-mais-radical/
├── index.html
├── package.json
├── vercel.json
├── vite.config.js
├── README.md
├── public/
│   └── header-turma-mais-radical-1600.webp
└── src/
    ├── main.jsx
    ├── App.jsx
    └── styles.css
```
